import type { Quad, Quad_Object } from '@rdfjs/types';

/**
 * What reading a text as a Turtle object list yields: the objects of the list, and the statements
 * about the blank nodes the objects hold, such as those of a `[ … ]` property list or a `( … )`
 * collection.
 */
export interface ObjectListReadResult {
    /**
     * The objects of the list, in the order they are written.
     */
    objects: Quad_Object[];

    /**
     * The statements about the blank nodes the objects hold, in document order.
     */
    quads: Quad[];
}
