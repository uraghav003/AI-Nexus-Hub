import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useDashboardSummary, useGetRecentActivity, useSubmitExecution, ExecutionStatus } from '@workspace/api-client-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Activity, Inbox, MessageCircle, Phone, Calendar, CheckSquare, Zap, Network, ShieldAlert, ListOrdered, Send, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import { motion } from 'framer-motion';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

// Orb Component
function AIStateOrb({ state }: { state: 'idle' | 'processing' | 'success' | 'paused' | 'error' }) {
  const getOrbStyle = () => {
    switch(state) {
      case 'idle': return "border-primary/50 shadow-[0_0_30px_rgba(0,212,255,0.4)]";
      case 'processing': return "border-primary shadow-[0_0_50px_rgba(0,212,255,0.8)]";
      case 'success': return "border-success shadow-[0_0_50px_rgba(16,185,129,0.8)]";
      case 'paused': return "border-warning shadow-[0_0_40px_rgba(245,158,11,0.6)]";
      case 'error': return "border-destructive shadow-[0_0_60px_rgba(244,63,94,0.8)]";
    }
  };

  const getInnerColor = () => {
    switch(state) {
      case 'idle': return "bg-primary/20";
      case 'processing': return "bg-primary/40";
      case 'success': return "bg-success/40";
      case 'paused': return "bg-warning/40";
      case 'error': return "bg-destructive/40";
    }
  };

  return (
    <div className="relative w-48 h-48 mx-auto my-8 flex items-center justify-center">
      {/* Outer rotating ring for processing */}
      {state === 'processing' && (
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
          className="absolute inset-0 rounded-full border-t-2 border-r-2 border-primary/80"
        />
      )}
      {state === 'processing' && (
        <motion.div
          animate={{ rotate: -360 }}
          transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
          className="absolute inset-4 rounded-full border-b-2 border-l-2 border-secondary/60"
        />
      )}
      
      {/* Main orb */}
      <motion.div
        animate={
          state === 'processing' 
            ? { scale: [1, 1.05, 1], opacity: [0.8, 1, 0.8] } 
            : state === 'error'
              ? { x: [-5, 5, -5, 5, 0], opacity: [1, 0.5, 1] }
              : { scale: [1, 1.02, 1], opacity: [0.6, 0.8, 0.6] }
        }
        transition={
          state === 'processing' 
            ? { duration: 1.5, repeat: Infinity }
            : state === 'error'
              ? { duration: 0.4, repeat: Infinity }
              : { duration: 3, repeat: Infinity }
        }
        className={`w-32 h-32 rounded-full border-2 backdrop-blur-md flex items-center justify-center ${getOrbStyle()} ${getInnerColor()}`}
      >
        {state === 'paused' && <AlertTriangle className="w-10 h-10 text-warning animate-pulse" />}
        {state === 'success' && <CheckCircle2 className="w-10 h-10 text-success" />}
        {state === 'error' && <ShieldAlert className="w-10 h-10 text-destructive" />}
        {state === 'processing' && <Activity className="w-10 h-10 text-primary animate-pulse" />}
        {state === 'idle' && <Zap className="w-10 h-10 text-primary/50" />}
      </motion.div>

      {/* Data stream particles */}
      {state === 'processing' && (
        <div className="absolute inset-0 pointer-events-none">
          {[...Array(6)].map((_, i) => (
            <motion.div
              key={i}
              initial={{ y: 50, opacity: 0, scale: 0 }}
              animate={{ y: -50, opacity: [0, 1, 0], scale: [0.5, 1, 0.5] }}
              transition={{ duration: 2, repeat: Infinity, delay: i * 0.3 }}
              className="absolute left-1/2 w-1 h-1 bg-primary rounded-full"
              style={{ x: Math.random() * 60 - 30 }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { data: summary } = useDashboardSummary({ query: { refetchInterval: 10000 } });
  const { data: activity } = useGetRecentActivity({ limit: 10 }, { query: { refetchInterval: 10000 } });
  const submitExecution = useSubmitExecution();
  const [instruction, setInstruction] = React.useState('');
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const handleCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim()) return;

    submitExecution.mutate({ data: { instruction } }, {
      onSuccess: () => {
        toast({
          title: "COMMAND ACCEPTED",
          description: "Instruction queued for processing.",
          variant: "default"
        });
        setInstruction('');
        queryClient.invalidateQueries({ queryKey: ['/api/executions'] });
        queryClient.invalidateQueries({ queryKey: ['/api/dashboard/activity'] });
      },
      onError: () => {
        toast({
          title: "COMMAND FAILED",
          description: "Failed to queue instruction.",
          variant: "destructive"
        });
      }
    });
  };

  const aiState = summary?.globalPaused 
    ? 'paused' 
    : summary?.activeExecutions && summary.activeExecutions > 0
      ? 'processing'
      : submitExecution.isSuccess
        ? 'success'
        : submitExecution.isError
          ? 'error'
          : 'idle';

  return (
    <ProtectedRoute>
      <Layout>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Command Area */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="border-primary/20 bg-card/80 backdrop-blur">
              <CardContent className="p-8">
                <AIStateOrb state={aiState} />
                <div className="text-center mb-8">
                  <h2 className="text-xl font-mono text-primary font-bold tracking-widest uppercase">
                    {aiState === 'idle' ? 'SYSTEM STANDBY' :
                     aiState === 'processing' ? 'PROCESSING DIRECTIVES' :
                     aiState === 'paused' ? 'SYSTEM HALTED' :
                     aiState === 'error' ? 'CRITICAL ERROR' : 'TASK COMPLETED'}
                  </h2>
                  <p className="text-sm text-muted-foreground font-mono mt-2">
                    AWAITING OPERATOR INPUT
                  </p>
                </div>

                <form onSubmit={handleCommand} className="relative">
                  <Input 
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    placeholder="Enter natural language directive..."
                    className="h-14 pl-4 pr-14 text-lg font-mono bg-background/50 border-primary/30 focus-visible:ring-primary focus-visible:border-primary shadow-inner"
                    disabled={submitExecution.isPending || summary?.globalPaused}
                  />
                  <Button 
                    type="submit" 
                    size="icon" 
                    className="absolute right-2 top-2 h-10 w-10"
                    disabled={submitExecution.isPending || !instruction.trim() || summary?.globalPaused}
                  >
                    <Send className="w-5 h-5" />
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Channels Summary Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard icon={Inbox} label="INBOX" value={summary?.unreadEmails} href="/inbox" />
              <StatCard icon={MessageCircle} label="WHATSAPP" value={summary?.openWhatsApp} href="/whatsapp" />
              <StatCard icon={Phone} label="CALLS" value={summary?.activeCalls} href="/calls" />
              <StatCard icon={Calendar} label="MEETINGS" value={summary?.upcomingMeetings} href="/meetings" />
              <StatCard icon={CheckSquare} label="ISSUES" value={summary?.openIssues} href="/projects" />
              <StatCard icon={Zap} label="AUTOMATIONS" value={summary?.activeAutomations} href="/automations" />
              <StatCard icon={ListOrdered} label="ACTIONS" value={summary?.todayActions} href="/executions" />
              <StatCard icon={Network} label="HEALTH" value={summary?.connectionHealth?.filter(h => h.status === 'connected').length} suffix={`/${summary?.connectionHealth?.length || 0}`} href="/connections" />
            </div>
          </div>

          {/* Activity Feed */}
          <div className="space-y-6">
            <Card className="h-[calc(100vh-8rem)] flex flex-col border-border/50">
              <CardHeader className="pb-3 border-b border-border/50">
                <CardTitle className="font-mono text-sm tracking-widest text-primary flex items-center gap-2">
                  <Activity className="w-4 h-4" />
                  LIVE TELEMETRY
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 overflow-y-auto p-0">
                <div className="divide-y divide-border/30">
                  {activity?.map((item) => (
                    <div key={item.id} className="p-4 hover:bg-white/5 transition-colors">
                      <div className="flex justify-between items-start mb-2">
                        <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">
                          {item.type.toUpperCase()}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDate(item.timestamp)}
                        </span>
                      </div>
                      <div className="font-mono text-sm mb-1">{item.title}</div>
                      <div className="text-xs text-muted-foreground line-clamp-2">{item.summary}</div>
                      {item.status && (
                        <div className="mt-2">
                           <Badge variant={item.status === 'completed' ? 'success' : item.status === 'failed' ? 'destructive' : 'secondary'} className="text-[10px]">
                            {item.status.toUpperCase()}
                          </Badge>
                        </div>
                      )}
                    </div>
                  ))}
                  {(!activity || activity.length === 0) && (
                    <div className="p-8 text-center text-muted-foreground font-mono text-xs">
                      NO RECENT ACTIVITY
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function StatCard({ icon: Icon, label, value = 0, suffix = '', href }: { icon: any, label: string, value?: number, suffix?: string, href: string }) {
  return (
    <Card className="border-border/50 hover:border-primary/50 transition-colors cursor-pointer group" onClick={() => window.location.href = href}>
      <CardContent className="p-4 flex flex-col items-center justify-center text-center">
        <Icon className="w-6 h-6 text-muted-foreground group-hover:text-primary mb-3 transition-colors" />
        <div className="text-2xl font-mono font-bold text-foreground">
          {value}{suffix}
        </div>
        <div className="text-[10px] tracking-widest font-mono text-muted-foreground mt-1">
          {label}
        </div>
      </CardContent>
    </Card>
  );
}
