/** Vite turns `file.txt?raw` into the text of that file. */
declare module '*?raw' {
  const text: string
  export default text
}
