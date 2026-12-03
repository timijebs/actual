import { darkThemeCss, paletteCss } from '@actual-app/components/themes';

import { guapwiseThemeCss } from './tokens';

/**
 * GuapWise is dark only. Rendered after Actual's own theme styles, so it
 * wins over whatever theme is picked in Settings.
 */
export function GuapwiseThemeStyle() {
  return (
    <>
      <style>{paletteCss}</style>
      <style>{darkThemeCss}</style>
      <style id="guapwise-theme">{guapwiseThemeCss}</style>
    </>
  );
}
