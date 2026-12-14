import { Lexer } from 'chevrotain';
import { MANCHESTER_TOKENS } from './tokens.js';

/**
 * A lexer for the class expressions and data ranges of the OWL 2 Manchester syntax.
 * https://www.w3.org/TR/owl2-manchester-syntax/
 */
export class ManchesterLexer extends Lexer {
    constructor() {
        super(MANCHESTER_TOKENS);
    }
}
