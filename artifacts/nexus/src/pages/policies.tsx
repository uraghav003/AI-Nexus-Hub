import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useGetPolicy, useUpdatePolicy, ChannelPolicy } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ShieldAlert, Save, Lock, Globe, Clock, DollarSign } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

export default function Policies() {
  const { data: policy, isLoading } = useGetPolicy();
  const updateMutation = useUpdatePolicy();
  const { toast } = useToast();

  const [localChannels, setLocalChannels] = React.useState<ChannelPolicy[]>([]);
  
  React.useEffect(() => {
    if (policy) {
      setLocalChannels(policy.channels);
    }
  }, [policy]);

  if (isLoading) return null;

  const handleChannelToggle = (index: number, enabled: boolean) => {
    const newChannels = [...localChannels];
    newChannels[index] = { ...newChannels[index], enabled };
    setLocalChannels(newChannels);
  };

  const handleSave = () => {
    updateMutation.mutate({ data: { channels: localChannels } }, {
      onSuccess: () => {
        toast({ title: "POLICY ENFORCED", description: "Security constraints updated." });
        queryClient.invalidateQueries({ queryKey: ['/api/policy'] });
      }
    });
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="max-w-4xl mx-auto space-y-6 pb-20">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-2xl font-mono font-bold text-primary flex items-center gap-3">
                <ShieldAlert className="w-6 h-6" />
                SECURITY POLICIES
              </h1>
              <p className="text-muted-foreground font-mono mt-2">Global constraints and channel permissions.</p>
            </div>
            <Button onClick={handleSave} disabled={updateMutation.isPending} className="gap-2 font-mono">
              <Save className="w-4 h-4" /> ENFORCE CHANGES
            </Button>
          </div>

          <Card className="border-warning/30 bg-warning/5 overflow-hidden relative">
            <div className="absolute top-0 left-0 w-1 h-full bg-warning" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-warning font-mono">
                <Lock className="w-5 h-5" /> GLOBAL OVERRIDE
              </CardTitle>
              <CardDescription className="font-mono text-warning/70">
                Managed via Header controls. Current status: {policy?.globalPaused ? 'PAUSED' : 'ACTIVE'}
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="border-border/50">
            <CardHeader className="border-b border-border/50 bg-card/50">
              <CardTitle className="font-mono text-lg flex items-center gap-2">
                <Globe className="w-5 h-5" /> CHANNEL PERMISSIONS
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-border/30">
              {localChannels.map((channel, idx) => (
                <div key={channel.channel} className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors">
                  <div>
                    <div className="font-mono font-bold uppercase tracking-widest text-sm mb-1">
                      {channel.channel.replace('_', ' ')}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono">
                      Limit: {channel.dailyLimit || 'UNLIMITED'} actions/day
                    </div>
                  </div>
                  <Switch 
                    checked={channel.enabled} 
                    onCheckedChange={(checked) => handleChannelToggle(idx, checked)}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-6">
            <Card className="border-border/50">
              <CardHeader className="border-b border-border/50 bg-card/50">
                <CardTitle className="font-mono text-lg flex items-center gap-2">
                  <DollarSign className="w-5 h-5" /> RESOURCE LIMITS
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-mono text-muted-foreground tracking-widest">DAILY COST CAP (USD)</label>
                  <Input type="number" defaultValue={policy?.dailyCostCapUsd || ''} className="font-mono" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-mono text-muted-foreground tracking-widest">GLOBAL ACTION LIMIT</label>
                  <Input type="number" defaultValue={policy?.dailyActionLimit || ''} className="font-mono" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/50">
              <CardHeader className="border-b border-border/50 bg-card/50">
                <CardTitle className="font-mono text-lg flex items-center gap-2">
                  <Clock className="w-5 h-5" /> TIME CONSTRAINTS
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-mono text-muted-foreground tracking-widest">TIMEZONE</label>
                  <Input defaultValue={policy?.timezone || 'UTC'} className="font-mono" readOnly />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-mono text-muted-foreground tracking-widest">QUIET HOURS START</label>
                    <Input type="time" defaultValue="22:00" className="font-mono" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-mono text-muted-foreground tracking-widest">QUIET HOURS END</label>
                    <Input type="time" defaultValue="07:00" className="font-mono" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
