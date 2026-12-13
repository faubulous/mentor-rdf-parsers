/**
 * A part of a text, by the offsets of its first character and of the character after its last.
 */
export interface TextRange {
    /**
     * The offset of the first character.
     */
    start: number;

    /**
     * The offset after the last character.
     */
    end: number;
}
