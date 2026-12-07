import { describe, expect, it } from 'vitest';
import type { Quad, Term } from '@rdfjs/types';
import { TurtleObjectListReader } from './object-list-reader.js';

const EX = 'http://example.org/';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const PREFIXES = { ex: EX };

/**
 * Read a text as an object list with the prefixes of the tests.
 * @param text The text.
 * @returns What the reader yields.
 */
function read(text: string) {
    return new TurtleObjectListReader().read(text, PREFIXES);
}

/**
 * The statements about a blank node, as predicate and object pairs.
 * @param quads The statements.
 * @param node The blank node.
 * @returns The pairs, the objects by their value.
 */
function statementsOf(quads: readonly Quad[], node: Term): [string, string][] {
    return quads.filter(quad => quad.subject.equals(node)).map(quad => [quad.predicate.value, quad.object.value]);
}

describe('TurtleObjectListReader', () => {
    it('reads the objects of a list in order, resolving prefixed names', () => {
        const result = read('ex:a, "text"@en, 42, <http://example.org/b>');

        expect(result?.objects.map(object => [object.termType, object.value])).toEqual([
            ['NamedNode', `${EX}a`],
            ['Literal', 'text'],
            ['Literal', '42'],
            ['NamedNode', `${EX}b`]
        ]);
        expect(result?.quads).toEqual([]);
    });

    it('reads the statements of a blank node and the items of a collection the objects hold, nested ones too', () => {
        const result = read('[ ex:p ex:b ; ex:q [ ex:r "deep" ] ], ( ex:c "d" )');
        const [node, list] = result!.objects;

        expect(node.termType).toBe('BlankNode');
        expect(statementsOf(result!.quads, node).map(([predicate]) => predicate)).toEqual([`${EX}p`, `${EX}q`]);

        const inner = result!.quads.find(quad => quad.subject.equals(node) && quad.predicate.value === `${EX}q`)!.object;

        expect(statementsOf(result!.quads, inner)).toEqual([[`${EX}r`, 'deep']]);
        expect(statementsOf(result!.quads, list)).toEqual([[`${RDF}first`, `${EX}c`], [`${RDF}rest`, expect.any(String)]]);
    });

    it('reads a labelled blank node and an empty collection as objects', () => {
        const result = read('_:x, ()');

        expect(result?.objects.map(object => object.termType)).toEqual(['BlankNode', 'NamedNode']);
        expect(result?.objects[1].value).toBe(`${RDF}nil`);
    });

    it('reads a text that ends in a comment', () => {
        expect(read('ex:a # the first')?.objects.map(object => object.value)).toEqual([`${EX}a`]);
    });

    it('reads no object list from a text that states more than its objects', () => {
        expect(read('ex:a ; ex:p ex:b')).toBeUndefined();
        expect(read('ex:a . ex:s ex:p ex:o')).toBeUndefined();
        expect(read('_:x . _:y ex:p ex:o')).toBeUndefined();
    });

    it('reads no object list from a text that does not parse or is empty', () => {
        expect(read('ex:a,')).toBeUndefined();
        expect(read('"open')).toBeUndefined();
        expect(read('unknown:a')).toBeUndefined();
        expect(read('')).toBeUndefined();
    });
});
