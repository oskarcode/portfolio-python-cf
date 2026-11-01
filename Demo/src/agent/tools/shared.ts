export const toolOutput = (value: unknown) => ({ output: [{ type: "text" as const, text: JSON.stringify(value) }] });
