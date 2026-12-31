import { send } from '@actual-app/core/platform/client/connection';
import type { Handlers } from '@actual-app/core/types/handlers';
import { createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';
import { t } from 'i18next';

import { resetApp } from '#app/appSlice';
import { closeBudget, loadAllFiles } from '#budgetfiles/budgetfilesSlice';
import {
  addNotification,
  removeNotification,
} from '#notifications/notificationsSlice';
import { loadGlobalPrefs } from '#prefs/prefsSlice';
import { createAppAsyncThunk } from '#redux';

const sliceName = 'user';

export const getUserData = createAppAsyncThunk(
  `${sliceName}/getUserData`,
  async (_, { dispatch, getState }) => {
    const data = await send('subscribe-get-user');
    const wasSignedIn = getState().user.data !== null;
    dispatch(loadUserData({ data }));
    // GuapWise: signed out from another device, with the budget open here.
    // It would look as if the server were offline, and never sync again.
    if (data === null && wasSignedIn && getState().prefs.local?.id) {
      await dispatch(signedOutElsewhere());
    }
    if (data && !data.offline) {
      dispatch(removeNotification({ id: 'signed-out-elsewhere' }));
    }
    return data;
  },
);

export const loggedIn = createAppAsyncThunk(
  `${sliceName}/loggedIn`,
  async (_, { dispatch }) => {
    await dispatch(getUserData());

    // We want to be careful about how we call loadAllFiles. It will
    // turn the files state from null into an array, indicating that
    // we've loaded the files at least once. This first attempt at
    // loading files is important - the manager uses files to decide
    // if it should create a new file automatically (if there are no
    // files). If we call it before we have a properly logged in
    // user, later on it could trigger the codepath which
    // automatically creates a file, but we really haven't loaded
    // their files yet.
    //
    // Since the above comment was written, We let in users even if
    // their account is invalid. So we should list all their files
    // regardless. Previously, we kicked users out to a "need payment
    // info" screen and we didn't want to call this.
    void dispatch(loadAllFiles());
  },
);

export const signOut = createAppAsyncThunk(
  `${sliceName}/signOut`,
  async (_, { dispatch }) => {
    dispatch(loadUserData({ data: null }));
    await send('subscribe-sign-out');

    void dispatch(getUserData());
    void dispatch(loadGlobalPrefs());
    void dispatch(closeBudget());
    // Handled in budgetSlice
    // dispatch({ type: constants.SIGN_OUT });
  },
);

/** GuapWise: the server no longer accepts this device's sign-in. */
export const signedOutElsewhere = createAppAsyncThunk(
  `${sliceName}/signedOutElsewhere`,
  async (_, { dispatch }) => {
    await dispatch(signOut());
    // After the budget is closed, which clears every notification
    await dispatch(closeBudget());
    dispatch(
      addNotification({
        notification: {
          id: 'signed-out-elsewhere',
          type: 'warning',
          sticky: true,
          title: t('This device was signed out'),
          message: t(
            'Sign in with your server password to carry on. Changes you made here that were not sent yet are kept, and go out then.',
          ),
        },
      }),
    );
  },
);

type UsersState = {
  data: Awaited<ReturnType<Handlers['subscribe-get-user']>> | null;
};

const initialState: UsersState = {
  data: null,
};

type GetUserDataPayload = {
  data: UsersState['data'];
};

const usersSlice = createSlice({
  name: sliceName,
  initialState,
  reducers: {
    loadUserData(state, action: PayloadAction<GetUserDataPayload>) {
      state.data = action.payload.data;
    },
  },
  extraReducers: builder => {
    builder.addCase(resetApp, state => state || initialState);
  },
});

export const { name, reducer, getInitialState } = usersSlice;

export const actions = {
  ...usersSlice.actions,
  getUserData,
  loggedIn,
  signOut,
};

export const { loadUserData } = actions;
