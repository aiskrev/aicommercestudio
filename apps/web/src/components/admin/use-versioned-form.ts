import { useState } from "react";

/**
 * A form over one part of a record whose parts share one version number. `version` is the one to send with the form.
 * It moves on only while this part is still what the form was filled from: after a colleague's change to the same part
 * the old version is sent and the server answers with a conflict, so their text is never overwritten unseen.
 * An untouched form follows the server; what was typed always stays. `content` is what counts as a change.
 */
export function useVersionedForm<T>(version: number, saved: T, content: (value: T) => unknown = (value) => value) {
  const [base, setBase] = useState({ version, saved });
  const [value, setValue] = useState(saved);
  const same = (a: T, b: T) => JSON.stringify(content(a)) === JSON.stringify(content(b));
  const dirty = !same(value, base.saved);

  // Adjusted while rendering, so that no frame shows an old form next to a new version.
  if (version !== base.version && (!dirty || same(saved, base.saved))) {
    setBase({ version, saved });
    if (!dirty) setValue(saved);
  }

  return {
    value,
    setValue,
    version: base.version,
    dirty,
    /** After the form's own save: the server's answer replaces what was sent, but not what was typed since. */
    commit: (nextVersion: number, nextSaved: T) => {
      setBase({ version: nextVersion, saved: nextSaved });
      setValue((current) => (current === value ? nextSaved : current));
    },
    /** Gives up what was typed and takes the newest state the page has. */
    discard: () => {
      setBase({ version, saved });
      setValue(saved);
    },
  };
}
