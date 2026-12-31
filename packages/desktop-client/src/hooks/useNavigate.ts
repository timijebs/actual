import { useCallback } from 'react';
import {
  useLocation,
  // oxlint-disable-next-line eslint/no-restricted-imports
  useNavigate as useNavigateReactRouter,
} from 'react-router';
import type {
  Location,
  NavigateFunction,
  NavigateOptions,
  To,
} from 'react-router';

export function useNavigate(): NavigateFunction {
  const location = useLocation();
  const navigate = useNavigateReactRouter();
  return useCallback(
    (to: To | number, options: NavigateOptions = {}) => {
      if (typeof to === 'number') {
        void navigate(to);
      } else {
        const { previousLocation, ...previousOriginalState } =
          location.state || {};

        // Opening the screen you are already on keeps where you came from.
        // Counting it as the previous screen would send the next press back
        // a page, and out of the app when there is no earlier page.
        const isHere = isSamePath(to, location);
        const optionsWithPrevLocation: NavigateOptions = {
          replace: options.replace || isHere ? true : undefined,
          ...options,
          state: {
            ...options?.state,
            previousLocation: isHere ? previousLocation : location,
          },
        };

        if (
          isHere ||
          previousLocation == null ||
          !isSamePath(to, previousLocation) ||
          JSON.stringify(options?.state || {}) !==
            JSON.stringify(previousOriginalState)
        ) {
          void navigate(to, optionsWithPrevLocation);
        } else {
          // `to` is the same as the previous location. Just go back.
          void navigate(-1);
        }
      }
    },
    [navigate, location],
  );
}

function isSamePath(to: To, location: Location) {
  return to === location.pathname + location.search + location.hash;
}
