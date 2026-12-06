import { createContext } from "react";

// Core 3.4.15 (owner decision): no large gunmetal boxes. True inside the expanded view: shared lists and cards drop
// their gunmetal boxes there (items sit on the starfield; only the focused one takes the grey plate).
export const OnStarfield = createContext(false);
