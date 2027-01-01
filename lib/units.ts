// Unit names for the KPI maths (KPI lineage conflict C15). These are plain `number` aliases: they change no value and no runtime
// behaviour, they only say which scale a figure is on. No imports, safe for client code.
/** A figure on the 0..100 scale, for example a yield of 5.0 or a default chance of 0.93 (per cent). */
export type Percent = number;
/** A figure on the 0..1 scale, for example a default chance of 0.0093. */
export type Fraction = number;
/** A figure in basis points (1 bp = 0.01 percentage points). */
export type BasisPoints = number;
