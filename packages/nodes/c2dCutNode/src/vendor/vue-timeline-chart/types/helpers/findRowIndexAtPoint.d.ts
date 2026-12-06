/**
 * Returns the index of the row that contains the point, or -1. The first `rowCount` rows must be stacked vertically from top to bottom.
 * Rows without height (e.g. `display: none`) are skipped.
 */
export declare function findRowIndexAtPoint(rows: ArrayLike<Element>, rowCount: number, point: {
    clientX: number;
    clientY: number;
}): number;
