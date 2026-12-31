import { tokens } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';

/**
 * Around fields that a phone screen shares with the laptop: on a phone they
 * get the size and the round corners of the phone's own ones.
 */
export const phoneFieldsClass = css({
  [`@media (max-width: ${tokens.breakpoint_small})`]: {
    '& input:not([type=checkbox]):not([type=radio])': {
      minHeight: 44,
      padding: '8px 12px',
      borderRadius: 14,
      borderColor: 'transparent',
      background: gw.surfaceRaised,
      // Smaller text makes an iPhone zoom in on the field
      fontSize: 16,
    },
    // An amount with its sign in front is one field
    '& div:has(> button + input)': {
      borderRadius: '14px !important',
      borderColor: 'transparent !important',
      background: `${gw.surfaceRaised} !important`,
    },
    '& button': {
      minHeight: 44,
      borderRadius: 14,
      fontSize: 15,
    },
  },
});
