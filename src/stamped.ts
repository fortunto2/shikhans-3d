/** `valley/far.bin` with the fingerprint of its content in the name: `valley/far.1a2b3c4d5e.bin` (the build's files and the page's requests: one rule). */
export const stamped = (file: string, print: string): string => file.replace(/(\.[^./]+)$/, `.${print}$1`);
