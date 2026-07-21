import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListProjects, useGetProjectsSummary, useGetProject, useSyncProjects } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckSquare, RefreshCw, Triangle, Circle, Square, Trello } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

export default function Projects() {
  const { data: summary } = useGetProjectsSummary({ query: { refetchInterval: 30000 } });
  const { data: projects } = useListProjects({ limit: 50 }, { query: { refetchInterval: 30000 } });
  const syncMutation = useSyncProjects();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const { toast } = useToast();

  const handleSync = () => {
    syncMutation.mutate({ data: { direction: 'bidirectional' } }, {
      onSuccess: () => {
        toast({ title: "SYNC INITIATED", description: "Cross-platform data synchronization started.", variant: "default" });
        queryClient.invalidateQueries({ queryKey: ['/api/projects'] });
      }
    });
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="flex h-[calc(100vh-8rem)] gap-6">
          {/* List View */}
          <div className="w-1/3 flex flex-col min-w-[350px]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-mono font-bold text-primary flex items-center gap-2">
                <CheckSquare className="w-5 h-5" />
                OPERATIONS
              </h2>
              <Button 
                size="sm" 
                variant="outline" 
                className="h-8 gap-2 font-mono text-xs"
                onClick={handleSync}
                disabled={syncMutation.isPending}
              >
                <RefreshCw className={cn("w-3 h-3", syncMutation.isPending && "animate-spin")} />
                SYNC
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <div className="bg-card/50 border border-border/50 rounded p-2 text-center flex flex-col justify-center">
                <div className="text-[10px] text-muted-foreground font-mono">NOTION</div>
                <div className="text-lg font-bold text-foreground flex items-center justify-center gap-2">
                  {summary?.bySource?.notion || 0}
                </div>
              </div>
              <div className="bg-card/50 border border-border/50 rounded p-2 text-center flex flex-col justify-center">
                <div className="text-[10px] text-muted-foreground font-mono">LINEAR</div>
                <div className="text-lg font-bold text-foreground flex items-center justify-center gap-2">
                  {summary?.bySource?.linear || 0}
                </div>
              </div>
            </div>

            <Card className="flex-1 overflow-hidden border-border/50 bg-card/50">
              <div className="h-full overflow-y-auto divide-y divide-border/30">
                {projects?.items.map(project => (
                  <div 
                    key={project.id} 
                    className={cn(
                      "p-4 cursor-pointer hover:bg-white/5 transition-colors border-l-2",
                      selectedProjectId === project.id ? "border-primary bg-primary/5" : "border-transparent"
                    )}
                    onClick={() => setSelectedProjectId(project.id)}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-sm font-bold truncate pr-2 text-foreground">
                        {project.title}
                      </span>
                      <Badge variant="outline" className="text-[9px] uppercase px-1 py-0 h-4 shrink-0 bg-background">
                        {project.source}
                      </Badge>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <Badge variant={project.status === 'Done' ? 'success' : project.status === 'In Progress' ? 'primary' : 'secondary'} className="text-[9px] uppercase">
                        {project.status}
                      </Badge>
                      <div className="text-[10px] font-mono text-muted-foreground">
                        {project.issueCount} ISSUES
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail View */}
          <div className="flex-1 flex flex-col min-w-0">
            {selectedProjectId ? (
              <ProjectDetail projectId={selectedProjectId} />
            ) : (
              <Card className="flex-1 flex flex-col items-center justify-center border-dashed border-border/50 bg-transparent">
                <Trello className="w-16 h-16 text-muted-foreground/30 mb-4" />
                <div className="text-muted-foreground font-mono">SELECT PROJECT DIRECTIVE</div>
              </Card>
            )}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function ProjectDetail({ projectId }: { projectId: string }) {
  const { data: projectDetail, isLoading } = useGetProject(projectId, { query: { enabled: !!projectId } });

  if (isLoading) return <div className="flex-1 flex items-center justify-center font-mono text-primary animate-pulse">LOADING SPECIFICATIONS...</div>;
  if (!projectDetail) return null;

  const getPriorityIcon = (priority: string | null | undefined) => {
    switch (priority?.toLowerCase()) {
      case 'high': return <Triangle className="w-3 h-3 text-warning" fill="currentColor" />;
      case 'urgent': return <Triangle className="w-3 h-3 text-destructive" fill="currentColor" />;
      case 'low': return <Triangle className="w-3 h-3 text-muted-foreground rotate-180" fill="currentColor" />;
      default: return <Circle className="w-3 h-3 text-secondary" />;
    }
  };

  return (
    <div className="flex flex-col h-full gap-4">
      <Card className="border-border/50 bg-card/80 shrink-0">
        <CardHeader className="pb-4">
          <div className="flex justify-between items-start">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <Badge variant="outline" className="text-[10px] font-mono bg-background">
                  {projectDetail.source.toUpperCase()} • {projectDetail.externalId}
                </Badge>
                <Badge variant="secondary" className="text-[10px] uppercase">
                  {projectDetail.status}
                </Badge>
              </div>
              <CardTitle className="text-2xl mb-2">{projectDetail.title}</CardTitle>
              {projectDetail.description && (
                <p className="text-sm text-muted-foreground font-sans line-clamp-2">
                  {projectDetail.description}
                </p>
              )}
            </div>
          </div>
        </CardHeader>
      </Card>

      <Card className="flex-1 overflow-hidden border-border/50 flex flex-col">
        <CardHeader className="py-3 px-4 border-b border-border/50 bg-card/50">
          <div className="font-mono text-sm font-bold flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4" /> ACTIVE ISSUES
            </div>
            <Badge variant="secondary">{projectDetail.issues.length}</Badge>
          </div>
        </CardHeader>
        <div className="flex-1 overflow-y-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="text-[10px] font-mono tracking-widest text-muted-foreground bg-background/50 sticky top-0 backdrop-blur">
              <tr>
                <th className="px-4 py-3 font-normal">ID</th>
                <th className="px-4 py-3 font-normal">TITLE</th>
                <th className="px-4 py-3 font-normal">STATUS</th>
                <th className="px-4 py-3 font-normal">PRIORITY</th>
                <th className="px-4 py-3 font-normal">ASSIGNEE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {projectDetail.issues.map(issue => (
                <tr key={issue.id} className="hover:bg-white/5 transition-colors group">
                  <td className="px-4 py-3 font-mono text-muted-foreground text-xs">{issue.externalId}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{issue.title}</td>
                  <td className="px-4 py-3">
                    <Badge variant={issue.status === 'Done' ? 'success' : 'outline'} className="text-[10px]">
                      {issue.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {getPriorityIcon(issue.priority)}
                      <span className="text-xs capitalize">{issue.priority || 'Normal'}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{issue.assignee || '--'}</td>
                </tr>
              ))}
              {projectDetail.issues.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground font-mono text-xs">
                    NO ISSUES DETECTED FOR THIS PROJECT
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
