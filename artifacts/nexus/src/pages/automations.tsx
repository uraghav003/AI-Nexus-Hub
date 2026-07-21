import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListAutomations, useToggleAutomation, Automation } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Zap, Play, Settings2, Plus, ArrowRight } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

export default function Automations() {
  const { data: automations } = useListAutomations({ query: { refetchInterval: 30000 } });
  const toggleMutation = useToggleAutomation();
  const { toast } = useToast();

  const handleToggle = (id: string, currentEnabled: boolean) => {
    toggleMutation.mutate({ id, data: { enabled: !currentEnabled } }, {
      onSuccess: () => {
        toast({ title: "PROTOCOL UPDATED", description: `Automation ${!currentEnabled ? 'enabled' : 'disabled'}.` });
        queryClient.invalidateQueries({ queryKey: ['/api/automations'] });
      }
    });
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-mono font-bold text-primary flex items-center gap-3">
              <Zap className="w-6 h-6" />
              AUTOMATION PROTOCOLS
            </h1>
            <Button className="font-mono tracking-widest gap-2">
              <Plus className="w-4 h-4" /> CREATE PROTOCOL
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {automations?.map(auto => (
              <AutomationCard 
                key={auto.id} 
                automation={auto} 
                onToggle={() => handleToggle(auto.id, auto.enabled)}
                isToggling={toggleMutation.isPending}
              />
            ))}
            
            {/* Add New Placeholder */}
            <Card className="border-dashed border-border/50 bg-transparent hover:border-primary/50 transition-colors cursor-pointer group flex flex-col items-center justify-center min-h-[250px]">
              <div className="w-12 h-12 rounded-full border border-dashed border-muted-foreground group-hover:border-primary flex items-center justify-center mb-4 transition-colors">
                <Plus className="w-6 h-6 text-muted-foreground group-hover:text-primary transition-colors" />
              </div>
              <div className="font-mono text-sm text-muted-foreground group-hover:text-primary transition-colors tracking-widest">
                DEFINE NEW PROTOCOL
              </div>
            </Card>
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function AutomationCard({ automation, onToggle, isToggling }: { automation: Automation, onToggle: () => void, isToggling: boolean }) {
  return (
    <Card className={cn(
      "border-border/50 relative overflow-hidden transition-all",
      automation.enabled ? "bg-card/80 border-primary/30" : "bg-card/30 opacity-75"
    )}>
      {automation.enabled && (
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary opacity-50" />
      )}
      <CardHeader className="pb-3">
        <div className="flex justify-between items-start mb-2">
          <Badge variant="outline" className="text-[10px] uppercase font-mono bg-background">
            {automation.channel.replace('_', ' ')}
          </Badge>
          <Switch 
            checked={automation.enabled} 
            onCheckedChange={onToggle}
            disabled={isToggling}
          />
        </div>
        <CardTitle className="text-lg leading-tight">{automation.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground font-sans line-clamp-2 min-h-[40px]">
          {automation.description}
        </p>

        <div className="bg-background/50 rounded-md p-3 border border-border/50 space-y-2">
          <div className="flex items-start gap-2">
            <Play className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="text-xs font-mono">
              <span className="text-muted-foreground">WHEN:</span> {automation.trigger}
            </div>
          </div>
          <div className="pl-2 border-l-2 border-border/50 ml-1.5 py-1">
            <ArrowRight className="w-3 h-3 text-muted-foreground" />
          </div>
          <div className="flex items-start gap-2">
            <Zap className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
            <div className="text-xs font-mono">
              <span className="text-muted-foreground">THEN:</span> Execute AI Workflow
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center text-[10px] font-mono text-muted-foreground pt-2">
          <div>RUNS: <span className="text-foreground">{automation.runCount}</span></div>
          {automation.lastRunAt && (
            <div>LAST: {formatDate(automation.lastRunAt)}</div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
