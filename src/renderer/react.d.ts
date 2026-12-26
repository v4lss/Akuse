import 'react';

// attributes that React 18 passes on without knowing them
declare module 'react' {
  interface HTMLAttributes<T> {
    inert?: '';
    fetchpriority?: 'high';
  }
}
