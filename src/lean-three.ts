import { Node } from 'three/webgpu';

// While three.js writes a shader it lists the children of every node of the graph anew, at each step, through a generator, a set,
// a list of names and a record for each child, and throws them all away. Of what this page asks for while its grass is written that
// was a half, and Safari keeps such rubbish for minutes: 200 to 350 MB on a phone. The same children in the same order, without it
// (lean-three.test.mjs: the programs stay the same to the letter).
type Child = { property: string; index?: number | string; childNode: Node };
type Lister = { _getChildren(ignores?: Set<unknown>): Child[]; getChildren(): Iterable<Node> };
const lists = Node.prototype as unknown as Lister;
const isNode = (v: unknown): v is Node => !!v && (v as Node).isNode === true;

/** Calls `found` for each child: own properties, then the items of arrays and of plain objects; names with an underscore are private. */
function each(node: object, ignores: Set<unknown> | null, found: (child: Node, property: string, index?: number | string) => void): void {
  const names = Object.keys(node);
  for (let k = 0; k < names.length; k++) {
    const property = names[k];
    if (property.charCodeAt(0) === 95) continue;
    const value = (node as Record<string, unknown>)[property];
    if (typeof value !== 'object' || value === null || value === node || ignores?.has(value)) continue;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) if (isNode(value[i])) found(value[i], property, i);
    } else if (isNode(value)) found(value, property);
    else if (Object.getPrototypeOf(value) === Object.prototype) {
      for (const index in value) {
        const child = (value as Record<string, unknown>)[index];
        if (index.charCodeAt(0) !== 95 && isNode(child)) found(child, property, index);
      }
    }
  }
}

const records: Lister['_getChildren'] = function (this: object, ignores) {
  const list: Child[] = [];
  ignores?.add(this); // (the walk of a cache key goes round no circle)
  each(this, ignores ?? null, (childNode, property, index) => list.push(index === undefined ? { property, childNode } : { property, index, childNode }));
  return list;
};
lists._getChildren = records;
lists.getChildren = function (this: Lister) {
  if (this._getChildren !== records) return this._getChildren().map((c) => c.childNode); // (a kind of node with an order of its own)
  const list: Node[] = [];
  each(this, null, (child) => list.push(child));
  return list;
};
