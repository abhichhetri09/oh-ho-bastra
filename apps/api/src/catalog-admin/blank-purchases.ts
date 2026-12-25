import { blankHasPurchases, getBlank, insertBlankPurchase } from "../db/gen";
import type { Queryable } from "../db/queryable";

/**
 * Records pieces added at the blank's current unit cost. A blank with no
 * purchase history yet gets one row for everything received so far, so
 * entering the cost later still counts what was already bought.
 */
export async function noteBlankPurchase(
  db: Queryable,
  blankId: string,
  added: number,
) {
  const blank = await getBlank(db, blankId);
  if (!blank?.unit_cost) return blank;
  const history = await blankHasPurchases(db, blankId);
  if (!history?.has_purchases) {
    if (blank.received > 0) {
      await insertBlankPurchase(db, {
        blank_id: blankId,
        quantity: blank.received,
        unit_cost: blank.unit_cost,
      });
    }
  } else if (added > 0) {
    await insertBlankPurchase(db, {
      blank_id: blankId,
      quantity: added,
      unit_cost: blank.unit_cost,
    });
  }
  return getBlank(db, blankId);
}
