import React, { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useLogin } from '@workspace/api-client-react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Terminal, Lock } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

export default function Login() {
  const { isAuthenticated, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const loginMutation = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { toast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (isAuthenticated) {
      setLocation('/');
    }
  }, [isAuthenticated, setLocation]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loginMutation.mutate(
      { data: { email, password } },
      {
        onSuccess: (data) => {
          // Persist session for all subsequent API calls
          if (data.sessionId) {
            localStorage.setItem('nexus_session_id', data.sessionId);
          }
          queryClient.setQueryData(['/api/auth/me'], data.owner);
          setLocation('/');
        },
        onError: () => {
          toast({
            title: "ACCESS DENIED",
            description: "Invalid credentials.",
            variant: "destructive",
          });
        }
      }
    );
  };

  if (isLoading) return null;

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute inset-0 z-0 flex items-center justify-center opacity-5">
        <div className="w-[800px] h-[800px] border-[1px] border-primary rounded-full" />
        <div className="w-[600px] h-[600px] border-[1px] border-primary rounded-full absolute" />
        <div className="w-[400px] h-[400px] border-[1px] border-primary rounded-full absolute" />
      </div>

      <div className="z-10 w-full max-w-md p-8 bg-card border border-primary/20 rounded-xl shadow-[0_0_50px_rgba(0,212,255,0.05)] relative backdrop-blur-sm">
        <div className="absolute -top-[1px] -left-[1px] w-4 h-4 border-t-2 border-l-2 border-primary" />
        <div className="absolute -top-[1px] -right-[1px] w-4 h-4 border-t-2 border-r-2 border-primary" />
        <div className="absolute -bottom-[1px] -left-[1px] w-4 h-4 border-b-2 border-l-2 border-primary" />
        <div className="absolute -bottom-[1px] -right-[1px] w-4 h-4 border-b-2 border-r-2 border-primary" />

        <div className="text-center mb-8">
          <Terminal className="w-12 h-12 text-primary mx-auto mb-4" />
          <h1 className="text-2xl font-mono font-bold tracking-widest text-primary drop-shadow-[0_0_8px_rgba(0,212,255,0.5)]">
            NEXUS COMMAND
          </h1>
          <p className="text-muted-foreground font-mono mt-2 text-sm tracking-widest">
            SECURE TERMINAL ACCESS
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className="text-xs font-mono text-primary/80">IDENTIFICATION (EMAIL)</label>
            <Input 
              type="email" 
              placeholder="owner@nexus.local" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="font-mono bg-background/50 border-primary/30 focus-visible:ring-primary focus-visible:border-primary"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-mono text-primary/80">AUTHENTICATION (PASSWORD)</label>
            <div className="relative">
              <Input 
                type="password" 
                placeholder="••••••••" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="font-mono bg-background/50 border-primary/30 focus-visible:ring-primary focus-visible:border-primary pl-10"
              />
              <Lock className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
            </div>
          </div>

          <Button 
            type="submit" 
            className="w-full font-mono tracking-widest relative group overflow-hidden" 
            disabled={loginMutation.isPending}
          >
            <span className="relative z-10 flex items-center justify-center gap-2">
              {loginMutation.isPending ? "AUTHENTICATING..." : "INITIALIZE LINK"}
            </span>
          </Button>
        </form>
      </div>
      
      <div className="absolute bottom-8 text-muted-foreground/50 font-mono text-xs text-center w-full">
        SYSTEM: ONLINE • ENCRYPTION: ACTIVE • STATUS: AWAITING INPUT
      </div>
    </div>
  );
}
