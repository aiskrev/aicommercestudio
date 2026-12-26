import { ButtonLink } from "@/components/ui/primitives";
import type { SiteContent } from "@/content";

export interface ConfiguratorLinks {
  packages: string;
  pricing: string;
  enquiry: string;
}

/** Public pages that work without the configurator: shown when it is switched off or cannot answer. */
export function OtherWays({ texts, links, heading: Heading = "h3" }: { texts: SiteContent["configurator"]["explain"]["ways"]; links: ConfiguratorLinks; heading?: "h2" | "h3" }) {
  return (
    <div className="grid gap-3" data-testid="configurator-other-ways">
      <Heading className="t-h3">{texts.title}</Heading>
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={links.enquiry} icon="arrowRight">
          {texts.enquiry}
        </ButtonLink>
        <ButtonLink href={links.packages} variant="secondary">
          {texts.packages}
        </ButtonLink>
        <ButtonLink href={links.pricing} variant="secondary">
          {texts.pricing}
        </ButtonLink>
      </div>
    </div>
  );
}
