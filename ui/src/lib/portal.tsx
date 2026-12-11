import { createContext, useContext } from 'react';

/**
 * Where Radix portals mount. An island shares dist/index.html with the vanilla app, whose <body> does not carry
 * the .compass-ui tokens, so its tooltips and popovers mount in a .compass-ui element instead of <body>.
 * The kit sets the tokens on <html> and leaves this undefined.
 */
export const PortalContainer = createContext<HTMLElement | undefined>(undefined);
export const usePortalContainer = () => useContext(PortalContainer);
