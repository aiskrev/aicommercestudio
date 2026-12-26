"""Why a configuration leads to its review, what its price depends on and what is still open.

Everything here is derived from the rules and the result in model.py: no second rule set, no amount that the review
does not already contain, and no delivery time. The web shows the words for the keys (content/*/configurator.ts); every
key is listed in the shared model file, so a missing word fails a web test.

The two comparison scopes are ordinary configurations evaluated by the same `review()`:

* minimal: the same project without the optional features, care, bespoke design and interactive elements. Facts about
  the project (pages, products, languages, migration, accessibility requirements, brand) stay as the visitor gave them.
* extended: the visitor's own choices plus the additions listed per project type in the model file.

They are shown for comparison only. Nothing is added to the visitor's configuration unless they choose it.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Literal

from app.configurator import model

Effect = Literal["published", "assessment", "included", "shared", "package", "third_party"]

WHY_KEYS: tuple[str, ...] = tuple(model.MODEL["why_keys"])
DRIVER_KEYS: tuple[str, ...] = (
    *model.MODEL["driver_keys"],
    *(f"feature:{name}" for name in model.MODEL["features"]),
    *(f"operation:{name}" for name in model.MODEL["operations"]),
)
OPEN_QUESTION_KEYS: tuple[str, ...] = tuple(model.MODEL["open_question_keys"])


@dataclass(frozen=True)
class Driver:
    """One thing the price depends on in this configuration.

    `published`: adds the line `item`, which has a published price. `shared`: covered by the line `item` that another
    choice already added, so it is not counted twice. `assessment`: no published price. `included`: part of the
    package. `package`: decides which package fits. `third_party`: paid to a provider, never part of our prices.
    """

    key: str
    effect: Effect
    item: str | None = None
    #: Without this one condition a different package would fit.
    switches_package: bool = False


@dataclass(frozen=True)
class Scope:
    key: Literal["minimal", "extended"]
    answers: model.Answers
    review: model.Review
    added: tuple[str, ...]
    removed: tuple[str, ...]


@dataclass(frozen=True)
class Explanation:
    why: tuple[str, ...]
    drivers: tuple[Driver, ...]
    open_questions: tuple[str, ...]
    scopes: tuple[Scope, ...]


def _why(answers: model.Answers) -> tuple[str, ...]:
    if answers.project_type != "online_store":
        return (f"type_{answers.project_type}",)
    return ("type_online_store", *(model.store_complete_causes(answers) or ("small_standard_store",)))


def _without_feature(answers: model.Answers, name: str) -> model.Answers:
    return replace(answers, features=tuple(item for item in answers.features if item != name))


def _drivers(answers: model.Answers, review: model.Review) -> tuple[Driver, ...]:
    lines = {item.reason: item for item in review.items}

    def switches(changed: model.Answers) -> bool:
        return model.recommend(changed) != review.package

    def line_effect(item: model.Item) -> Effect:
        return "published" if item.band else "assessment"

    found: list[Driver] = [Driver("package", line_effect(review.items[0]), review.package)]

    if answers.project_type == "online_store" and answers.products != "up_to_50":
        found.append(
            Driver("catalogue_over_50", "package", switches_package=switches(replace(answers, products="up_to_50")))
        )
    if answers.store_migration:
        found.append(
            Driver("store_migration", "package", switches_package=switches(replace(answers, store_migration=False)))
        )

    without_scope_condition = {
        "additional_languages": replace(answers, languages="one"),
        "content_migration": replace(answers, content_migration=False),
        "bespoke_design": replace(answers, design_level="standard"),
    }
    for key in model.MODEL["driver_keys"]:
        if key in review.unpriced:
            changed = without_scope_condition.get(key)
            found.append(Driver(key, "assessment", switches_package=changed is not None and switches(changed)))
    if answers.interactive_elements and "interactive_elements" not in review.unpriced:
        found.append(Driver("interactive_elements", "included"))

    for name in answers.features:
        reason = f"feature:{name}"
        switched = switches(_without_feature(answers, name))
        if name in review.included:
            found.append(Driver(reason, "included", switches_package=switched))
        elif reason in review.unpriced:
            found.append(Driver(reason, "assessment", switches_package=switched))
        elif reason in lines:
            found.append(Driver(reason, line_effect(lines[reason]), lines[reason].key, switched))
        else:  # the same service is already a line because of an earlier feature
            found.append(Driver(reason, "shared", model.MODEL["priced_features"][name], switched))

    for name in answers.operations:
        reason = f"operation:{name}"
        if name == "hosting":
            found.append(Driver(reason, "third_party"))
        elif reason in lines:
            found.append(Driver(reason, line_effect(lines[reason]), lines[reason].key))
        else:
            found.append(Driver(reason, "assessment"))
    return tuple(found)


def _open_questions(answers: model.Answers, review: model.Review) -> tuple[str, ...]:
    """What a person has to ask before a written quote. Dependencies of the chosen scope, not extra services."""
    features = set(answers.features)
    store = answers.project_type == "online_store"
    connected = features & {"crm", "erp", "invoicing", "marketing"}
    asked = {
        "content_source": True,
        "access": answers.build == "redesign"
        or answers.content_migration
        or answers.store_migration
        or bool(connected),
        "product_data": answers.products != "none",
        "stock_source": store or "erp" in features,
        "payment_terms": store or "payments" in features,
        "courier_terms": "shipping" in features,
        "content_migration_volume": answers.content_migration,
        "store_migration_source": answers.store_migration,
        "integration_api": bool(connected),
        "translations": answers.languages != "one",
        "user_roles": answers.project_type == "custom_application"
        or bool(features & {"customer_accounts", "user_dashboard"}),
        "booking_rules": "booking" in features,
        "ai_data_and_review": "ai_assistant" in features,
        "accessibility_level": answers.accessibility,
        "brand_materials": answers.branding == "new" or answers.design_level == "bespoke",
        "support_scope": bool(set(answers.operations) - {"hosting"}),
        "support_owner": not set(answers.operations) - {"hosting"},
        "deadline": answers.timeline != "flexible",
        "budget_or_scope": "budget_below_starting_price" in review.review_reasons,
    }
    return tuple(key for key in OPEN_QUESTION_KEYS if asked[key])


def _scopes(answers: model.Answers) -> tuple[Scope, ...]:
    def scope(key: Literal["minimal", "extended"], changed: model.Answers) -> Scope:
        def difference(first: model.Answers, second: model.Answers) -> tuple[str, ...]:
            return (
                *(f"feature:{name}" for name in first.features if name not in second.features),
                *(("bespoke_design",) if first.design_level == "bespoke" and second.design_level != "bespoke" else ()),
                *(("interactive_elements",) if first.interactive_elements and not second.interactive_elements else ()),
                *(f"operation:{name}" for name in first.operations if name not in second.operations),
            )

        return Scope(
            key=key,
            answers=changed,
            review=model.review(changed),
            added=difference(changed, answers),
            removed=difference(answers, changed),
        )

    additions = model.MODEL["extended_scope"][answers.project_type]
    return (
        scope(
            "minimal",
            replace(answers, features=(), operations=(), design_level="standard", interactive_elements=False),
        ),
        scope(
            "extended",
            replace(
                answers,
                features=tuple(
                    name
                    for name in model.MODEL["features"]
                    if name in answers.features or name in additions["features"]
                ),
                operations=tuple(
                    name
                    for name in model.MODEL["operations"]
                    if name in answers.operations or name in additions["operations"]
                ),
            ),
        ),
    )


def explain(answers: model.Answers, review: model.Review) -> Explanation:
    """The explanation of a review that `model.review(answers)` returned."""
    return Explanation(
        why=_why(answers),
        drivers=_drivers(answers, review),
        open_questions=_open_questions(answers, review),
        scopes=_scopes(answers),
    )
