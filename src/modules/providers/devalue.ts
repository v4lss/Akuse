/**
 * Decode SvelteKit's devalue "flattened" format:
 * values are stored in an array and objects reference others by index.
 */
const unflatten = (data: any[]): any => {
  const hydrated: any[] = new Array(data.length);

  const hydrate = (index: number): any => {
    if (index === -1) return undefined; // UNDEFINED
    if (index === -3) return NaN;
    if (index === -4) return Infinity;
    if (index === -5) return -Infinity;
    if (index === -6) return -0;
    if (index < 0) return null;
    if (index in hydrated) return hydrated[index];

    const value = data[index];

    if (value === null || typeof value !== 'object') {
      hydrated[index] = value;
    } else if (Array.isArray(value)) {
      if (typeof value[0] === 'string') {
        // special types: ["Date", "..."], ["Set", ...], ["Map", ...], etc.
        const [type, ...rest] = value;
        switch (type) {
          case 'Date':
            hydrated[index] = new Date(rest[0]);
            break;
          case 'Set':
            hydrated[index] = new Set(rest.map(hydrate));
            break;
          case 'Map': {
            const map = new Map();
            hydrated[index] = map;
            for (let i = 0; i < rest.length; i += 2)
              map.set(hydrate(rest[i]), hydrate(rest[i + 1]));
            break;
          }
          default:
            hydrated[index] = rest[0];
        }
      } else {
        const arr: any[] = [];
        hydrated[index] = arr;
        for (const i of value) arr.push(hydrate(i));
      }
    } else {
      const obj: any = {};
      hydrated[index] = obj;
      for (const key of Object.keys(value)) obj[key] = hydrate(value[key]);
    }

    return hydrated[index];
  };

  return hydrate(0);
};

/** the page data of a SvelteKit `__data.json`, merged into one object */
export const readPageData = (data: any): any => {
  const result: any = {};
  for (const node of data?.nodes ?? []) {
    if (node?.type === 'data' && Array.isArray(node.data)) {
      Object.assign(result, unflatten(node.data));
    }
  }
  return result;
};
