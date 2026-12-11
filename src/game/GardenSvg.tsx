import { createContext, useContext, useId, type ComponentProps } from "react";
import Svg, { Defs, FeColorMatrix, Filter, G } from "react-native-svg";

export const GrayscaleContext = createContext(false);

/** Desaturates scene art on both web and native when its enclosing character or speaker is blocked. */
export function GardenSvg({ children, ...props }: ComponentProps<typeof Svg>) {
  const grayscale = useContext(GrayscaleContext);
  const id = "grayscale-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <Svg {...props}>
      {grayscale ? (
        <>
          <Defs>
            <Filter id={id} x="-20%" y="-20%" width="140%" height="140%">
              <FeColorMatrix type="saturate" values="0" />
            </Filter>
          </Defs>
          <G filter={`url(#${id})`}>{children}</G>
        </>
      ) : children}
    </Svg>
  );
}
