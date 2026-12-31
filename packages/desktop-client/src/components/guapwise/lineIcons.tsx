import type { SVGProps } from 'react';

import { PhoneIcon } from './phone/icons';
import type { PhoneIconName } from './phone/icons';

/**
 * GuapWise's line icons as components, for the menus that take an icon with
 * a width, as Actual's own icons do.
 */
function lineIcon(name: PhoneIconName) {
  return function LineIcon({ width = 20 }: SVGProps<SVGSVGElement>) {
    return <PhoneIcon name={name} size={Number(width)} />;
  };
}

export const LineBudget = lineIcon('budget');
export const LineInsights = lineIcon('insights');
export const LineBills = lineIcon('repeat');
export const LinePayees = lineIcon('shop');
export const LineTag = lineIcon('tag');
export const LineRules = lineIcon('bolt');
export const LineBank = lineIcon('accounts');
export const LineAccount = lineIcon('card');
export const LineAddAccount = lineIcon('addCard');
export const LineGuides = lineIcon('book');
export const LineSettings = lineIcon('gear');
export const LinePlus = lineIcon('plus');
export const LineEye = lineIcon('eye');
export const LineHelp = lineIcon('help');
export const LineChat = lineIcon('chat');
export const LineDownload = lineIcon('download');
export const LineSliders = lineIcon('sliders');
export const LineReport = lineIcon('list');
