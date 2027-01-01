// Receipt chain for quilt game-learn experiments.
// Same fnv1a64 idiom as quilt-arcade shared/kit.mjs.

import { fnv1a64, canon, GENESIS_PREV, verifyChain } from '../../../shared/kit.mjs';

export { fnv1a64, canon, GENESIS_PREV, verifyChain };

export function chainRows(payloads) {
  const rows = [];
  let prev = GENESIS_PREV;
  for (let i = 0; i < payloads.length; i++) {
    const fields = { seq: i + 1, ...payloads[i] };
    const row = {
      ...fields,
      prev_hash: prev,
      row_hash: fnv1a64(canon({ ...fields, prev_hash: prev })),
    };
    rows.push(row);
    prev = row.row_hash;
  }
  return rows;
}

export function seal(name, body) {
  const rows = chainRows([{ kind: name, body_hash: fnv1a64(canon(body)) }]);
  return { name, body, chain: rows, tip: rows[rows.length - 1].row_hash };
}
