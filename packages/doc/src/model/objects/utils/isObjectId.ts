/**
 * Whether a value is one the parser takes as an object's `id`: a string that is not empty
 * and not the name of a property every plain object has. Hosts key plain objects by id;
 * `objects["__proto__"] = x` sets the prototype instead of an entry, and the object is lost
 * from every scan.
 *
 * @param value - Any value, as from a file or a clipboard. Whether another object of the
 *   document has the same id is not looked at, nor is white space: " " passes
 * @returns False for "" and for names such as "constructor", "toString" and "__proto__"
 */
export const isObjectId = (value: unknown): value is string =>
	typeof value === "string" && value !== "" && !(value in Object.prototype);
