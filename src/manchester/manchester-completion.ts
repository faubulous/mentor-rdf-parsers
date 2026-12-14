import type { ManchesterEntityKind } from './entity-kind.js';
import type { TextRange } from './text-range.js';

/**
 * What may be written at the caret of a Manchester text: the kinds of entities whose names fit
 * there, and the keywords.
 */
export interface ManchesterCompletion {
    /**
     * The part of the text a picked completion replaces: the name or keyword being typed at the
     * caret, or an empty range at the caret.
     */
    range: TextRange;

    /**
     * The kinds of entities whose names fit at the caret.
     */
    expects: ManchesterEntityKind[];

    /**
     * The keywords that fit at the caret, as they are written.
     */
    keywords: string[];
}
