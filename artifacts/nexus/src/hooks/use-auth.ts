import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { useEffect, useState } from 'react';
import { getMe, type Owner } from '@workspace/api-client-react';

export function useAuth() {
  const [location, setLocation] = useLocation();
  const [isInitializing, setIsInitializing] = useState(true);

  const { data: user, error, isLoading } = useQuery<Owner, Error>({
    queryKey: ['/api/auth/me'],
    queryFn: async () => {
      try {
        const result = await getMe();
        return result;
      } catch (e: any) {
        throw e;
      }
    },
    retry: false,
  });

  useEffect(() => {
    if (!isLoading) {
      setIsInitializing(false);
    }
  }, [isLoading]);

  useEffect(() => {
    if (!isInitializing && !user && location !== '/login') {
      setLocation('/login');
    }
  }, [user, isInitializing, location, setLocation]);

  return {
    user,
    isLoading: isInitializing || isLoading,
    error,
    isAuthenticated: !!user,
  };
}
