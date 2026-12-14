import type { TextRange } from './text-range.js';

/**
 * A problem of a Manchester text: a syntax error, or a name that stands for no entity, for several,
 * or for one of a kind that may not be written where it is.
 */
export interface ManchesterProblem {
    /**
     * The part of the text the problem is at.
     */
    range: TextRange;

    /**
     * A description of the problem.
     */
    message: string;
}
