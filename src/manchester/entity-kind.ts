/**
 * The kind of an entity a name of the Manchester syntax stands for, which decides where it may be
 * written: a class, an object or data property, a datatype or an individual.
 */
export type ManchesterEntityKind = 'class' | 'objectProperty' | 'dataProperty' | 'datatype' | 'individual';
