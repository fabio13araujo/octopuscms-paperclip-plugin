import { useState } from "react";
import {
  MetricCard,
  Spinner,
  StatusBadge,
  usePluginAction,
  usePluginData,
  usePluginToast,
  type PluginPageProps,
  type PluginWidgetProps,
} from "@paperclipai/plugin-sdk/ui";

interface SiteStatusItem {
  siteId: string;
  label: string;
  serverUrl: string;
  isDefault: boolean;
  connected: boolean;
  serverVersion?: string;
  toolsCount: number;
  error?: string;
  toolsPreview?: Array<{ name: string; description: string }>;
}

export function OctopusDashboardWidget({ context }: PluginWidgetProps) {
  const { data, loading, error } = usePluginData<{ sites: SiteStatusItem[] }>(
    "octopus-sites-status",
    { companyId: context.companyId },
  );

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: 12 }}>
        <Spinner />
        <span>Verificando sites OctopusCMS…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 12, fontSize: 13 }}>
        Erro ao consultar OctopusCMS: {error.message}
      </div>
    );
  }

  const sites = data?.sites || [];
  const connectedCount = sites.filter((s) => s.connected).length;

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <MetricCard
        label="OctopusCMS Multi-Site"
        value={`${connectedCount}/${sites.length} online`}
      />
      {sites.map((site) => (
        <div
          key={site.siteId}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid rgba(128,128,128,0.22)",
            fontSize: 12,
          }}
        >
          <div>
            <strong>{site.label}</strong> ({site.siteId})
            <div style={{ opacity: 0.7 }}>{site.serverUrl}</div>
          </div>
          <StatusBadge
            status={site.connected ? "ok" : "error"}
            label={site.connected ? `${site.toolsCount} tools` : "Offline"}
          />
        </div>
      ))}
    </div>
  );
}

export function OctopusPage({ context }: PluginPageProps) {
  const toast = usePluginToast();
  const { data, loading, error, refresh } = usePluginData<{ sites: SiteStatusItem[] }>(
    "octopus-sites-status",
    { companyId: context.companyId },
  );
  const testConnection = usePluginAction("test-connection");
  const runHealthAudit = usePluginAction("run-health-audit");
  const [auditResult, setAuditResult] = useState<{ siteId: string; report: any } | null>(null);
  const [busySiteId, setBusySiteId] = useState<string | null>(null);

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 24 }}>
        <Spinner />
        <span>Carregando instâncias OctopusCMS conectadas…</span>
      </div>
    );
  }

  if (error) {
    return <div style={{ padding: 24 }}>Erro ao carregar console OctopusCMS: {error.message}</div>;
  }

  const sites = data?.sites || [];

  async function handleTest(siteId: string) {
    setBusySiteId(siteId);
    try {
      const res: any = await testConnection({ companyId: context.companyId, siteId });
      toast({
        tone: "success",
        title: `Conectado a ${siteId}`,
        body: `MCP v${res?.serverVersion || "?"} com ${res?.toolsCount || 0} ferramentas.`,
      });
      refresh?.();
    } catch (err: any) {
      toast({
        tone: "error",
        title: `Falha ao testar ${siteId}`,
        body: err?.message || "Erro desconhecido",
      });
    } finally {
      setBusySiteId(null);
    }
  }

  async function handleAudit(siteId: string) {
    setBusySiteId(siteId);
    try {
      const res: any = await runHealthAudit({ companyId: context.companyId, siteId });
      setAuditResult({ siteId, report: res?.report });
      toast({
        tone: "success",
        title: `Auditoria concluída (${siteId})`,
        body: `Score: ${res?.report?.score ?? "?"}/100`,
      });
    } catch (err: any) {
      toast({
        tone: "error",
        title: `Erro na auditoria (${siteId})`,
        body: err?.message || "Erro desconhecido",
      });
    } finally {
      setBusySiteId(null);
    }
  }

  return (
    <div style={{ display: "grid", gap: 16, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>OctopusCMS MCP Bridge (Multi-Site)</h2>
          <p style={{ margin: "4px 0 0", opacity: 0.75, fontSize: 13 }}>
            Os agentes desta companhia podem usar <code>octopus_list_sites</code>,{" "}
            <code>octopus_discover_tools</code> e <code>octopus_call_tool</code>.
          </p>
        </div>
        <button type="button" onClick={() => refresh?.()}>
          Atualizar Status
        </button>
      </div>

      {sites.length === 0 ? (
        <div
          style={{
            padding: 16,
            borderRadius: 10,
            border: "1px dashed rgba(128,128,128,0.4)",
            fontSize: 13,
          }}
        >
          Nenhum site OctopusCMS configurado ainda. Abra as configurações deste plugin no
          Paperclip para adicionar URLs <code>/api/mcp</code> e seus Secrets <code>octo_mcp_*</code>.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {sites.map((site) => (
            <div
              key={site.siteId}
              style={{
                padding: 14,
                borderRadius: 10,
                border: "1px solid rgba(128,128,128,0.25)",
                display: "grid",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>{site.label}</strong> <code>{site.siteId}</code>{" "}
                  {site.isDefault && <StatusBadge status="info" label="Padrão" />}
                  <div style={{ fontSize: 12, opacity: 0.7 }}>{site.serverUrl}</div>
                </div>
                <StatusBadge
                  status={site.connected ? "ok" : "error"}
                  label={
                    site.connected
                      ? `Online · v${site.serverVersion} · ${site.toolsCount} tools`
                      : `Erro: ${site.error || "Offline"}`
                  }
                />
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={busySiteId === site.siteId}
                  onClick={() => handleTest(site.siteId)}
                >
                  Testar Conexão
                </button>
                <button
                  type="button"
                  disabled={busySiteId === site.siteId || !site.connected}
                  onClick={() => handleAudit(site.siteId)}
                >
                  Auditoria Site Health
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {auditResult && (
        <div
          style={{
            padding: 14,
            borderRadius: 10,
            border: "1px solid rgba(128,128,128,0.25)",
            fontSize: 12,
          }}
        >
          <strong>Resultado Site Health ({auditResult.siteId}):</strong>
          <pre style={{ marginTop: 8, overflowX: "auto" }}>
            {JSON.stringify(auditResult.report, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
