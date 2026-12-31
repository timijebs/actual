declare module 'xml2js' {
  // oxlint-disable-next-line typescript/no-explicit-any
  export function parseStringPromise(xml: any, options?: object): Promise<any>;
  export const processors: { stripPrefix: (name: string) => string };
}
