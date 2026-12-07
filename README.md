# Mentor RDF Parsers

[![License: LGPL-2.1](https://img.shields.io/badge/License-LGPL--2.1-blue.svg)](https://opensource.org/licenses/LGPL-2.1)
[![Coverage](https://img.shields.io/endpoint?url=https://faubulous.github.io/mentor-rdf-parsers/coverage-badge.json)](https://faubulous.github.io/mentor-rdf-parsers/)
[![npm downloads](https://img.shields.io/npm/dm/@faubulous/mentor-rdf-parsers.svg)](https://www.npmjs.com/package/@faubulous/mentor-rdf-parsers)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue.svg)](https://www.typescriptlang.org/)
[![RDF 1.2](https://img.shields.io/badge/RDF-1.2-green.svg)](https://www.w3.org/TR/rdf12-concepts/)

Standards-compliant, fault-tolerant parsers for RDF languages, built with [Chevrotain](https://chevrotain.io/). Designed for IDEs and language tools where error recovery and concrete syntax tree (CST) access are essential.

## Features

- **Standards Compliance** — Implements grammar productions from W3C specifications
- **Fault Tolerance** — Recovers from syntax errors and continues parsing
- **Concrete Syntax Trees** — Full token access with positions for tooling
- **RDF/JS Quads** — Reader classes produce [RDF/JS](https://rdf.js.org/data-model-spec/)-compliant quads
- **Blank Node Tracking** — Pre-assigned IDs for IDE features like "go to definition"

## Supported Languages

| Language | Parser | Reader | Specification |
|----------|:------:|:------:|---------------|
| N-Triples | ✓ | ✓ | [RDF 1.2 N-Triples](https://www.w3.org/TR/rdf12-n-triples/) |
| N-Quads | ✓ | ✓ | [RDF 1.2 N-Quads](https://www.w3.org/TR/rdf12-n-quads/) |
| Turtle | ✓ | ✓ | [RDF 1.2 Turtle](https://www.w3.org/TR/rdf12-turtle/) |
| TriG | ✓ | ✓ | [RDF 1.2 TriG](https://www.w3.org/TR/rdf12-trig/) |
| N3 | ✓ | ✓ | [W3C N3](https://w3c.github.io/N3/spec/) |
| SPARQL 1.2 | ✓ | ✓ | [SPARQL 1.2 Query](https://www.w3.org/TR/sparql12-query/) |

The SPARQL reader is special: SPARQL is a query language, not a data language,
so `SparqlReader` produces an RDF *representation of the query itself* using the
[SPARQL Syntax Vocabulary](vocab/sparql-syntax.ttl) (`https://w3id.org/sparql-syntax#`,
prefix `sparql:`) — queries become introspectable RDF in the spirit of SPIN, covering
all SPARQL 1.2 query forms, updates and RDF 1.2 features.

## Installation

```bash
npm install @faubulous/mentor-rdf-parsers
```

## Quick Start

```typescript
import { TurtleLexer, TurtleParser, TurtleReader } from '@faubulous/mentor-rdf-parsers';

const input = `
  @prefix ex: <http://example.org/> .
  ex:Alice ex:knows ex:Bob .
`;

// Tokenize → Parse → Read
const lexResult = new TurtleLexer().tokenize(input);
const cst = new TurtleParser().parse(lexResult.tokens);
const quads = new TurtleReader().visit(cst);

console.log(quads[0].subject.value); // "http://example.org/Alice"
```

## Architecture

```mermaid
flowchart LR
    A[Input String] --> B[Lexer]
    B -->|tokens| C[Parser]
    C -->|CST| D[Reader]
    D -->|quads| E[RDF/JS Quads]
    
    B -.->|lexing errors| F[errors]
    C -.->|parsing errors| F
```

| Component | Purpose |
|-----------|---------|
| **Lexer** | Tokenizes input string into a token stream |
| **Parser** | Produces a concrete syntax tree (CST) from tokens |
| **Reader** | Walks the CST and produces RDF/JS Quad objects |

### Reading quads without a syntax tree

When only the quads are needed, such as when loading a document into a store, a quad reader reads them straight from the token stream: `TurtleQuadReader`, `TrigQuadReader`, `NTriplesQuadReader` and `NQuadsQuadReader`. They skip the parser and the CST, which makes them many times faster than parsing and reading on large documents (`npm run perf` measures Turtle), and they emit the same quads with the same blank node ids. `read` stops at the first error and throws a `QuadReaderError` that carries the offending token.

```typescript
import { TurtleLexer, TurtleQuadReader } from '@faubulous/mentor-rdf-parsers';

const tokens = new TurtleLexer().tokenize(input).tokens;
const quads = new TurtleQuadReader().read(tokens);
```

### Reading documents with errors

`readStatements` reads a document statement by statement and skips the statements that have errors, so that a document being edited still yields the quads of everything else in it. A statement with an error is dropped as a whole, including the quads it emitted before the error, and a directive with an error declares nothing. Reading resumes after the next period, or at the next token that can only begin a statement, such as `@prefix` or `GRAPH`. In TriG, a broken statement inside a graph block is skipped up to its period or the end of the block, and reading never resumes inside a block, so no statement of a block lands in the default graph; a block that is not closed is dropped with everything after it. Nothing is guessed: a statement missing its period is dropped together with the statement after it.

```typescript
import { TurtleLexer, TurtleQuadReader } from '@faubulous/mentor-rdf-parsers';

const tokens = new TurtleLexer().tokenize(input).tokens;
const { quads, errors } = new TurtleQuadReader().readStatements(tokens);
```

`errors` holds the first error of each statement skipped. To report all the errors of a document with their positions, hand it to the parser of its syntax, whose error recovery collects them.

### Reading an object list

`TurtleObjectListReader` reads a text as a Turtle object list, the part of a statement after its predicate, such as values copied out of a document: `ex:a, "text"@en, [ ex:p ex:b ], ( 1 2 )`. It yields the objects in order, and the statements about the blank nodes they hold. A text that does not parse, or that states anything else, such as another predicate after `;` or another statement after `.`, yields `undefined`.

```typescript
import { TurtleObjectListReader } from '@faubulous/mentor-rdf-parsers';

const result = new TurtleObjectListReader().read('ex:a, [ ex:p ex:b ]', { ex: 'http://example.org/' });
// result.objects: the named node ex:a and a blank node; result.quads: the statement of the blank node
```

### Blank node ids

The lexers assign each blank node its id when they tokenize, in the token's payload (`getBlankNodeIdFromToken`), and every reader names the blank node by it, so the tokens, the quads and the quad contexts of a document agree. `createFileBlankNodeIdGenerator(uri)` scopes the ids to a file. The Turtle, TriG and N3 lexers also tell it where each anonymous blank node (`[ … ]`, `( … )`, a formula, an annotation or a reifier) is written: the subject, the predicate and its place among the anonymous values of that predicate, or its place among the anonymous subjects of its graph. The id is a hash of that place, so it stays the same when the document changes elsewhere. The default generator numbers blank nodes in token order (`b0`, `b1`, …).

## Documentation

### Examples by Language

| Language | Guide |
|----------|-------|
| Turtle | [docs/examples/turtle.md](docs/examples/turtle.md) |
| N-Triples | [docs/examples/n-triples.md](docs/examples/n-triples.md) |
| N-Quads | [docs/examples/n-quads.md](docs/examples/n-quads.md) |
| TriG | [docs/examples/trig.md](docs/examples/trig.md) |
| N3 | [docs/examples/n3.md](docs/examples/n3.md) |
| SPARQL | [docs/examples/sparql.md](docs/examples/sparql.md) |

### Advanced Topics

- [Error Handling](docs/error-handling.md) — Fault-tolerant parsing and error collection
- [Blank Node IDs](docs/blank-node-ids.md) — Pre-assigned identifiers for IDE integration

## Error Handling

Parsers collect errors instead of throwing, allowing partial results:

```typescript
const parser = new TurtleParser();
const cst = parser.parse(tokens, false); // Pass false to collect errors

// Check all error sources
console.log(lexResult.errors);       // Lexer errors
console.log(parser.errors);          // Parser errors
console.log(parser.semanticErrors);  // Semantic errors (e.g., undefined prefixes)
```

See [Error Handling Guide](docs/error-handling.md) for details.

## Token Access

Each language exports its token array for use in formatters and syntax highlighters:

```typescript
import { TurtleTokens, SparqlTokens } from '@faubulous/mentor-rdf-parsers';

console.log(TurtleTokens.map(t => t.name));
```

## Testing

```bash
npm test
```

The test suite includes over 1,500 tests covering all supported languages and the official W3C conformance test suites.

## License

[LGPL-2.1-or-later](LICENSE)
