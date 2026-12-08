import type { Quad, Quad_Object, Term } from '@rdfjs/types';
import { TurtleLexer } from './parser.js';
import { TurtleQuadReader } from './quad-reader.js';
import type { ObjectListReadResult } from './object-list-read-result.js';

/**
 * The IRI of the subject the objects of a read text are stated about.
 */
const LIST_SUBJECT = 'urn:mentor:object-list:subject';

/**
 * The IRI of the predicate the objects of a read text are stated with.
 */
const LIST_PREDICATE = 'urn:mentor:object-list:predicate';

/**
 * Reads a text as a Turtle object list, the part of a statement after its predicate, such as
 * `ex:a, "text"@en, [ ex:p ex:b ], ( 1 2 )`: the form values take when they are copied out of a
 * document or typed in by hand. Prefixed names are resolved against the prefixes given. A text that
 * states anything besides its objects and the blank nodes they hold, such as another predicate
 * after `;` or another statement after `.`, is no object list.
 */
export class TurtleObjectListReader {
    /**
     * Read a text as an object list.
     * @param text The text.
     * @param prefixes The namespace IRIs the prefixed names of the text may use, by prefix.
     * @returns The objects and the statements about the blank nodes they hold, or `undefined` where
     * the text does not parse or is no object list.
     */
    read(text: string, prefixes: Record<string, string> = {}): ObjectListReadResult | undefined {
        const quads = this._readStatements(this._documentOf(text, prefixes));

        if (!quads) {
            return undefined;
        }

        const objects = quads.filter(quad => this._isListStatement(quad)).map(quad => quad.object);
        const nested = quads.filter(quad => !this._isListStatement(quad));

        if (objects.length === 0 || !this._holdsOnlyItsNodes(objects, nested)) {
            return undefined;
        }

        return { objects, quads: nested };
    }

    /**
     * Read the statements of a document, all of which must read without errors.
     * @param document The document.
     * @returns The quads, or `undefined` where the document has an error.
     */
    private _readStatements(document: string): Quad[] | undefined {
        const lexed = new TurtleLexer().tokenize(document);

        if (lexed.errors.length > 0) {
            return undefined;
        }

        try {
            const read = new TurtleQuadReader().readStatements(lexed.tokens);

            return read.errors.length === 0 ? read.quads : undefined;
        } catch {
            return undefined;
        }
    }

    /**
     * The document a text is read in: the declarations of the prefixes, and the text as the object
     * list of a statement about a subject of the reader. The text ends on a line of its own, so a
     * comment at its end does not hide the end of the statement.
     * @param text The text.
     * @param prefixes The namespace IRIs, by prefix.
     * @returns The document.
     */
    private _documentOf(text: string, prefixes: Record<string, string>): string {
        const declarations = Object.entries(prefixes).map(([prefix, namespace]) => `@prefix ${prefix}: <${namespace}> .\n`).join('');

        return `${declarations}<${LIST_SUBJECT}> <${LIST_PREDICATE}> ${text}\n.`;
    }

    /**
     * Indicate whether a quad states an object of the list.
     * @param quad The quad.
     * @returns `true` for a quad about the subject of the reader with its predicate.
     */
    private _isListStatement(quad: Quad): boolean {
        return quad.subject.termType === 'NamedNode' && quad.subject.value === LIST_SUBJECT && quad.predicate.value === LIST_PREDICATE;
    }

    /**
     * Indicate whether the statements beside the objects are all about the blank nodes the objects
     * hold, directly or through other such blank nodes.
     * @param objects The objects.
     * @param nested The other statements.
     * @returns `true` where no statement is about anything else.
     */
    private _holdsOnlyItsNodes(objects: readonly Quad_Object[], nested: readonly Quad[]): boolean {
        const held = new Set<string>();
        const pending: Term[] = [...objects];

        while (pending.length > 0) {
            const term = pending.pop()!;

            if (term.termType !== 'BlankNode' || held.has(term.value)) {
                continue;
            }

            held.add(term.value);

            for (const quad of nested) {
                if (quad.subject.termType === 'BlankNode' && quad.subject.value === term.value) {
                    pending.push(quad.object);
                }
            }
        }

        return nested.every(quad => quad.subject.termType === 'BlankNode' && held.has(quad.subject.value));
    }
}
