export type SetCode = {
  raw: string;
  letter: string | null;
  number: number | null;
};

const CODE_RE = /^\[([A-Za-z]+)(\d+)\]\s*/;
const LEADING_BRACKET = /^\[([^\]]+)\]\s*/;

// "Steps: Hold 45 s, Press 10 s, Lift 5 s" at the end of a note drives the
// timer for that row. It's instructions for the clock, not for reading, so
// it comes off the shown note and is handed back on its own.
const STEPS_RE = /\bsteps:\s*/i;

// "Extra." right after the set code marks a row that only happens on a
// morning with time to spare. the session hides it until you add it, and
// the day's time estimate leaves it out.
const EXTRA_RE = /^extra\b\.?\s*/i;

// "Start: 75/60 kg" is the first heavy and back-off weight of a new lift
// scheme. the app reads it until there's a session to go by.
const START_RE = /\bstart:\s*([\d.]+)\s*\/\s*([\d.]+)\s*kg\b\.?\s*/i;

export function startWeightsKg(notes: string | null): { top: number; back: number } | null {
  const m = notes?.match(START_RE);
  return m ? { top: Number(m[1]), back: Number(m[2]) } : null;
}

function splitSteps(raw: string): { cleanNotes: string; stepsText: string | null; optional: boolean } {
  const optional = EXTRA_RE.test(raw.trim());
  const text = raw.trim().replace(EXTRA_RE, "").replace(START_RE, "");
  const m = text.match(STEPS_RE);
  if (!m || m.index == null) return { cleanNotes: text.trim(), stepsText: null, optional };
  return {
    cleanNotes: text.slice(0, m.index).trim().replace(/[.,;]\s*$/, ""),
    stepsText: text.slice(m.index + m[0].length).trim(),
    optional,
  };
}

export function isOptionalRow(notes: string | null): boolean {
  return parseSetCode(notes).optional;
}

export function parseSetCode(notes: string | null): {
  code: SetCode | null;
  cleanNotes: string;
  stepsText: string | null;
  optional: boolean;
} {
  if (!notes) return { code: null, cleanNotes: "", stepsText: null, optional: false };
  const structured = notes.match(CODE_RE);
  if (structured) {
    return {
      code: {
        raw: `${structured[1]}${structured[2]}`,
        letter: structured[1].toUpperCase(),
        number: Number(structured[2]),
      },
      ...splitSteps(notes.slice(structured[0].length)),
    };
  }
  const loose = notes.match(LEADING_BRACKET);
  if (loose) {
    return {
      code: { raw: loose[1], letter: null, number: null },
      ...splitSteps(notes.slice(loose[0].length)),
    };
  }
  return { code: null, ...splitSteps(notes) };
}

export type WithSetCode<T> = T & {
  code: SetCode | null;
  cleanNotes: string;
};

export type SupersetGroup<T> = {
  id: string;
  letter: string | null;
  items: Array<WithSetCode<T>>;
};

export function groupIntoSupersets<T extends { id: string; notes: string | null; order_index: number }>(
  exercises: T[],
): SupersetGroup<T>[] {
  const decorated: WithSetCode<T>[] = exercises
    .slice()
    .sort((a, b) => a.order_index - b.order_index)
    .map((e) => {
      const { code, cleanNotes } = parseSetCode(e.notes);
      return { ...e, code, cleanNotes };
    });

  const groups: SupersetGroup<T>[] = [];
  for (const ex of decorated) {
    const letter = ex.code?.letter ?? null;
    const lastGroup = groups[groups.length - 1];
    if (letter && lastGroup && lastGroup.letter === letter) {
      lastGroup.items.push(ex);
    } else {
      groups.push({
        id: letter ? `${letter}-${ex.id}` : ex.id,
        letter,
        items: [ex],
      });
    }
  }
  return groups;
}
