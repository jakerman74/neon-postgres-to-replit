import { useQueryClient } from "@tanstack/react-query";
import { 
  useGetSyncStatus, 
  useTriggerSync, 
  useHealthCheck, 
  getGetSyncStatusQueryKey,
  getHealthCheckQueryKey
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { cn, formatDuration, formatRelativeTime } from "@/lib/utils";
import { Activity, AlertCircle, CheckCircle2, Clock, Play, Server, Zap } from "lucide-react";

export default function Dashboard() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: healthData, isError: isHealthError } = useHealthCheck({
    query: {
      refetchInterval: 30000,
      queryKey: getHealthCheckQueryKey(),
    }
  });

  const { data: syncStatus, isLoading: isSyncLoading, isError: isSyncError } = useGetSyncStatus({
    query: {
      refetchInterval: 30000,
      queryKey: getGetSyncStatusQueryKey(),
    }
  });

  const triggerSync = useTriggerSync();

  const isRunning = syncStatus?.isRunning || false;
  const isPending = triggerSync.isPending;

  const handleTriggerSync = () => {
    triggerSync.mutate(undefined, {
      onSuccess: () => {
        toast({
          title: "Sync triggered",
          description: "A manual sync operation has been started.",
        });
        queryClient.invalidateQueries({ queryKey: getGetSyncStatusQueryKey() });
      },
      onError: (error) => {
        if (error.status === 409) {
          toast({
            title: "Sync in progress",
            description: "A sync operation is already running.",
            variant: "destructive",
          });
        } else {
          toast({
            title: "Trigger failed",
            description: "Failed to trigger manual sync.",
            variant: "destructive",
          });
        }
      }
    });
  };

  return (
    <div className="min-h-screen bg-gray-50/50 p-6 md:p-12 font-mono text-sm">
      <div className="mx-auto max-w-4xl space-y-8">
        
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-gray-900" data-testid="text-title">
              Database Sync
            </h1>
            <p className="text-gray-500 font-sans" data-testid="text-subtitle">
              Neon to Postgres replication monitor
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2" data-testid="status-api-health">
              {isHealthError ? (
                <Badge variant="destructive" className="font-mono">
                  <AlertCircle className="mr-1 h-3 w-3" /> API Offline
                </Badge>
              ) : healthData ? (
                <Badge variant="outline" className="text-green-600 bg-green-50/50 border-green-200 font-mono">
                  <CheckCircle2 className="mr-1 h-3 w-3" /> API Online
                </Badge>
              ) : (
                <Badge variant="outline" className="text-gray-500 font-mono">
                  <Activity className="mr-1 h-3 w-3" /> Checking...
                </Badge>
              )}
            </div>

            <Button 
              onClick={handleTriggerSync} 
              disabled={isRunning || isPending}
              data-testid="button-trigger-sync"
              className="font-mono"
            >
              {isRunning || isPending ? (
                <>
                  <Activity className="mr-2 h-4 w-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <Play className="mr-2 h-4 w-4" />
                  Sync Now
                </>
              )}
            </Button>
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-gray-500" />
                Current Status
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isSyncLoading ? (
                <div className="h-8 animate-pulse bg-gray-200 rounded w-1/2" />
              ) : isSyncError ? (
                <div className="text-red-500 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" /> Failed to load status
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "h-3 w-3 rounded-full",
                      isRunning ? "bg-blue-500 animate-pulse" : "bg-gray-300"
                    )} />
                    <span className="text-lg font-semibold" data-testid="status-is-running">
                      {isRunning ? "Running" : "Idle"}
                    </span>
                  </div>
                  
                  {syncStatus?.lastRunSuccess !== undefined && syncStatus?.lastRunSuccess !== null && (
                    <div className="flex items-center gap-2 mt-4 text-sm" data-testid="status-last-run-success">
                      {syncStatus.lastRunSuccess ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-green-500" />
                          <span className="text-gray-600">Last run succeeded</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-4 w-4 text-red-500" />
                          <span className="text-red-600">Last run failed</span>
                        </>
                      )}
                    </div>
                  )}

                  {syncStatus?.lastRunError && (
                    <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-md text-red-700 text-xs break-all" data-testid="text-last-run-error">
                      {syncStatus.lastRunError}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="h-4 w-4 text-gray-500" />
                Last Run Details
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isSyncLoading ? (
                <div className="space-y-4">
                  <div className="h-4 animate-pulse bg-gray-200 rounded w-2/3" />
                  <div className="h-4 animate-pulse bg-gray-200 rounded w-1/2" />
                </div>
              ) : (
                <div className="space-y-6">
                  <div>
                    <p className="text-gray-500 text-xs mb-1 uppercase tracking-wider">Triggered</p>
                    <p className="text-gray-900 font-medium" data-testid="text-last-run-time">
                      {formatRelativeTime(syncStatus?.lastRunAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs mb-1 uppercase tracking-wider">Duration</p>
                    <p className="text-gray-900 font-medium" data-testid="text-last-run-duration">
                      {formatDuration(syncStatus?.lastRunDurationMs)}
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>
    </div>
  );
}
