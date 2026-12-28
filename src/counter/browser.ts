/** The browser's family and major version, and nothing finer: which of them have WebGPU is the question. An app's own window (Instagram, a messenger) is not the phone's browser. */
export function browserOf(ua: string): string {
  const named: [string, RegExp][] = [
    ['instagram', /Instagram (\d+)/], ['facebook', /FBAV\/(\d+)/], ['yandex', /YaBrowser\/(\d+)/], ['samsung', /SamsungBrowser\/(\d+)/],
    ['edge', /Edg(?:e|A|iOS)?\/(\d+)/], ['opera', /(?:OPR|OPT|OPiOS)\/(\d+)/], ['firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['android_app', /; wv\).*Chrome\/(\d+)/], ['chrome', /(?:Chrome|CriOS)\/(\d+)/], ['safari', /Version\/(\d+).*Safari\//], ['ios_app', /(?:iPhone|CPU) OS (\d+)/],
  ];
  for (const [name, at] of named) {
    const found = at.exec(ua);
    if (found) return `${name} ${found[1]}`;
  }
  return 'other';
}
