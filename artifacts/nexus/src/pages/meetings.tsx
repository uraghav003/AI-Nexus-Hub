import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListMeetings, useGetMeeting, useCreateMeeting, MeetingStatus } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar, Video, Users, FileText, CheckSquare, Plus } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { queryClient } from '@/lib/queryClient';

export default function Meetings() {
  const { data: meetings } = useListMeetings({ limit: 50 }, { query: { refetchInterval: 30000 } });
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(null);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'in_progress': return 'primary';
      case 'upcoming': return 'secondary';
      case 'completed': return 'outline';
      case 'cancelled': return 'destructive';
      default: return 'default';
    }
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="flex h-[calc(100vh-8rem)] gap-6">
          {/* List View */}
          <div className="w-1/3 flex flex-col min-w-[350px]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-mono font-bold text-primary flex items-center gap-2">
                <Calendar className="w-5 h-5" />
                SCHEDULER
              </h2>
              <Button size="sm" variant="outline" className="h-8 gap-1 font-mono text-xs">
                <Plus className="w-3 h-3" /> NEW
              </Button>
            </div>

            <Card className="flex-1 overflow-hidden border-border/50 bg-card/50">
              <div className="h-full overflow-y-auto divide-y divide-border/30">
                {meetings?.items.map(meeting => (
                  <div 
                    key={meeting.id} 
                    className={cn(
                      "p-4 cursor-pointer hover:bg-white/5 transition-colors border-l-2",
                      selectedMeetingId === meeting.id ? "border-primary bg-primary/5" : "border-transparent",
                      meeting.status === 'in_progress' ? "border-l-primary bg-primary/5 animate-pulse" : ""
                    )}
                    onClick={() => setSelectedMeetingId(meeting.id)}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-sm font-bold truncate pr-2 text-foreground">
                        {meeting.title}
                      </span>
                      <Badge variant={getStatusColor(meeting.status)} className="text-[9px] uppercase px-1 py-0 h-4 shrink-0">
                        {meeting.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground mb-2 flex items-center gap-2">
                      <Calendar className="w-3 h-3" />
                      {formatDate(meeting.startAt)}
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                        <Users className="w-3 h-3" /> {meeting.attendeeCount}
                      </div>
                      <div className="flex gap-1">
                        {meeting.hasNotes && <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 bg-background">NOTES</Badge>}
                        {meeting.joinUrl && <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-primary/50 text-primary">TEAMS</Badge>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail View */}
          <div className="flex-1 flex flex-col min-w-0">
            {selectedMeetingId ? (
              <MeetingDetail meetingId={selectedMeetingId} />
            ) : (
              <Card className="flex-1 flex flex-col items-center justify-center border-dashed border-border/50 bg-transparent">
                <Video className="w-16 h-16 text-muted-foreground/30 mb-4" />
                <div className="text-muted-foreground font-mono">SELECT EVENT LOG</div>
              </Card>
            )}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function MeetingDetail({ meetingId }: { meetingId: string }) {
  const { data: meetingDetail, isLoading } = useGetMeeting(meetingId, { query: { enabled: !!meetingId } });

  if (isLoading) return <div className="flex-1 flex items-center justify-center font-mono text-primary animate-pulse">FETCHING EVENT DATA...</div>;
  if (!meetingDetail) return null;

  return (
    <div className="flex flex-col h-full gap-4 overflow-y-auto">
      <Card className="border-border/50 bg-card/80 shrink-0">
        <CardHeader className="pb-4">
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="text-2xl mb-2">{meetingDetail.title}</CardTitle>
              <div className="text-sm text-primary font-mono flex items-center gap-4">
                <span className="flex items-center gap-2"><Calendar className="w-4 h-4" /> {formatDate(meetingDetail.startAt)}</span>
                <span>TO</span>
                <span>{formatDate(meetingDetail.endAt).split(',')[1]}</span>
              </div>
            </div>
            {meetingDetail.joinUrl && (
              <Button asChild className="gap-2 shadow-[0_0_15px_rgba(0,212,255,0.3)]">
                <a href={meetingDetail.joinUrl} target="_blank" rel="noreferrer">
                  <Video className="w-4 h-4" /> JOIN TEAMS
                </a>
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-3 gap-4 shrink-0">
        <Card className="border-border/50 col-span-1">
          <CardHeader className="py-3 px-4 border-b border-border/50">
            <div className="font-mono text-sm font-bold flex items-center gap-2">
              <Users className="w-4 h-4" /> ROSTER
            </div>
          </CardHeader>
          <CardContent className="p-4">
            <ul className="space-y-3">
              {meetingDetail.attendees.map((att, i) => (
                <li key={i} className="flex justify-between items-center text-sm">
                  <span className="truncate pr-2">{att.name || att.email}</span>
                  <Badge variant={att.rsvp === 'accepted' ? 'success' : att.rsvp === 'declined' ? 'destructive' : 'secondary'} className="text-[9px] uppercase">
                    {att.rsvp}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="border-border/50 col-span-2">
          <CardHeader className="py-3 px-4 border-b border-border/50">
            <div className="font-mono text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4" /> AGENDA
            </div>
          </CardHeader>
          <CardContent className="p-4">
            <p className="text-sm font-sans whitespace-pre-wrap text-foreground/90">
              {meetingDetail.agenda || "No agenda provided."}
            </p>
          </CardContent>
        </Card>
      </div>

      {(meetingDetail.notes || meetingDetail.actionItems.length > 0) && (
        <Card className="border-primary/30 bg-primary/5 flex-1 min-h-[300px]">
          <CardHeader className="py-3 px-4 border-b border-primary/20">
            <div className="font-mono text-sm font-bold text-primary flex items-center gap-2">
              <CheckSquare className="w-4 h-4" /> AI SYNTHESIS
            </div>
          </CardHeader>
          <CardContent className="p-6 grid grid-cols-2 gap-8">
            <div>
              <div className="text-[10px] font-mono mb-3 text-primary/70 tracking-widest">MEETING NOTES</div>
              <p className="text-sm font-sans leading-relaxed text-foreground/90 whitespace-pre-wrap">
                {meetingDetail.notes || "No notes generated."}
              </p>
            </div>
            <div>
              <div className="text-[10px] font-mono mb-3 text-primary/70 tracking-widest">ACTION ITEMS</div>
              <ul className="space-y-3">
                {meetingDetail.actionItems.map((item, i) => (
                  <li key={i} className="text-sm font-sans flex items-start gap-3 bg-background/50 p-3 rounded border border-border/50">
                    <span className="text-primary mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
                {meetingDetail.actionItems.length === 0 && (
                  <div className="text-sm text-muted-foreground">No action items detected.</div>
                )}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
