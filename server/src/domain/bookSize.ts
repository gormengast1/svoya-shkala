// Объём книги для подбора: от и до, страниц включительно
export const SIZES = [[1, 150], [151, 350], [351, 500], [501, Infinity]] as const;
export const sizeOf = (pages: number | null) => (pages ? SIZES.findIndex(([, max]) => pages <= max) : -1);
