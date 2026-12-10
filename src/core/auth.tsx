import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import {
  getSession,
  getSessionGeneration,
  getUserInformation,
  logout,
  restoreSession,
  setSession,
  subscribeSession,
  subscribeUserInformation,
} from "./client";
import {
  ensureUserInformation,
  refreshUserInformation,
} from "./user-information";
import { RecordData, Session } from "./contracts";
type Auth = {
  session: Session | null;
  userInformation: RecordData | null;
  ready: boolean;
  error: string;
  userInformationError: string;
  refreshUserInformation: () => Promise<RecordData>;
  retry: () => Promise<void>;
  logout: typeof logout;
  save: typeof setSession;
};
const Context = createContext<Auth>({
  session: null,
  userInformation: null,
  ready: false,
  error: "",
  userInformationError: "",
  refreshUserInformation,
  retry: async () => {},
  logout,
  save: setSession,
});
export function AuthProvider({ children }: React.PropsWithChildren) {
  const [session, update] = useState<Session | null>(getSession());
  const [userInformation, updateUserInformation] = useState<RecordData | null>(
    getUserInformation(),
  );
  const [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [userInformationError, setUserInformationError] = useState("");
  const retrySequence = useRef(0);
  const profileAttempt = useRef<number | null>(null);
  const retry = useCallback(async () => {
    const attempt = ++retrySequence.current;
    const expected = getSessionGeneration();
    setReady(false);
    setError("");
    try {
      await restoreSession();
      if (retrySequence.current === attempt) update(getSession());
    } catch (e) {
      if (
        retrySequence.current === attempt &&
        getSessionGeneration() === expected
      )
        setError(
          e instanceof Error
            ? e.message
            : "Could not restore your session. Please retry.",
        );
    } finally {
      if (retrySequence.current === attempt) setReady(true);
    }
  }, []);
  useEffect(() => {
    const unsubscribe = subscribeSession((value) => {
      update(value);
      setError("");
    });
    const unsubscribeUserInformation = subscribeUserInformation((value) => {
      updateUserInformation(value);
      setUserInformationError("");
    });
    let disposed = false;
    void Promise.resolve().then(() => {
      if (!disposed) return retry();
    });
    const subscription = AppState.addEventListener("change", (state) => {
      const activeSession = getSession();
      if (
        state === "active" &&
        activeSession?.verified &&
        activeSession.expiry <= Date.now() + 30000
      )
        void retry();
    });
    return () => {
      disposed = true;
      unsubscribe();
      unsubscribeUserInformation();
      subscription.remove();
    };
  }, [retry]);
  const refreshProfile = useCallback(async () => {
    setUserInformationError("");
    try {
      return await refreshUserInformation();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not load user information.";
      setUserInformationError(message);
      throw e;
    }
  }, []);
  useEffect(() => {
    if (
      !ready ||
      !session?.verified ||
      userInformation ||
      profileAttempt.current === getSessionGeneration()
    )
      return;
    const attempt = getSessionGeneration();
    profileAttempt.current = attempt;
    void ensureUserInformation().catch((e) => {
      if (getSessionGeneration() === attempt)
        setUserInformationError(
          e instanceof Error
            ? e.message
            : "Could not load user information.",
        );
    });
  }, [ready, session?.verified, userInformation]);
  return (
    <Context.Provider
      value={{
        session,
        userInformation,
        ready,
        error,
        userInformationError,
        refreshUserInformation: refreshProfile,
        retry,
        logout,
        save: setSession,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useAuth = () => useContext(Context);
