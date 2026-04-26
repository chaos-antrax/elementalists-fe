import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, type PlayerProfile } from "../api/client";

interface Session {
  token: string;
  player: PlayerProfile;
}

export interface AuthContextValue {
  isLoading: boolean;
  session: Session | null;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const SESSION_STORAGE_KEY = "elementalists.session";

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredSession(): Session | null {
  const rawSession = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!rawSession) {
    return null;
  }

  try {
    return JSON.parse(rawSession) as Session;
  } catch {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

function writeStoredSession(session: Session | null) {
  if (!session) {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return;
  }

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const bootstrapSession = async () => {
      const storedSession = readStoredSession();
      if (!storedSession) {
        setIsLoading(false);
        return;
      }

      try {
        const response = await api.getMe(storedSession.token);
        const nextSession = {
          token: storedSession.token,
          player: response.player,
        };
        setSession(nextSession);
        writeStoredSession(nextSession);
      } catch {
        writeStoredSession(null);
      } finally {
        setIsLoading(false);
      }
    };

    void bootstrapSession();
  }, []);

  const persistSession = useCallback((nextSession: Session | null) => {
    setSession(nextSession);
    writeStoredSession(nextSession);
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const response = await api.login(username, password);
      persistSession({
        token: response.token,
        player: response.player,
      });
    },
    [persistSession],
  );

  const register = useCallback(
    async (username: string, password: string) => {
      const response = await api.register(username, password);
      persistSession({
        token: response.token,
        player: response.player,
      });
    },
    [persistSession],
  );

  const logout = useCallback(async () => {
    const token = session?.token;
    persistSession(null);

    if (token) {
      try {
        await api.logout(token);
      } catch {
        // The client can safely clear local auth even if the server is unavailable.
      }
    }
  }, [persistSession, session?.token]);

  const value = useMemo(
    () => ({
      isLoading,
      session,
      login,
      register,
      logout,
    }),
    [isLoading, login, logout, register, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { AuthContext };
