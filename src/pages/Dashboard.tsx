import { useState, useEffect } from "react"
import { motion } from "framer-motion"
import { 
  Search, 
  Filter, 
  Download,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  Clock,
  TrendingUp,
  Calendar,
  MoreHorizontal,
  FileText
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import TimeSeriesChart from "@/components/charts/TimeSeriesChart"
import RULComparisonChart from "@/components/charts/RULComparisonChart"
import RULDistributionChart from "@/components/charts/RULDistributionChart"
// Removed ThresholdGauge cards per request

const API_BASE = "http://localhost:8000"

const getRiskBadge = (level: string) => {
  switch (level) {
    case 'high':
      return <Badge variant="destructive">High Risk</Badge>
    case 'medium':
      return <Badge variant="outline" className="border-warning text-warning">Medium Risk</Badge>
    case 'low':
      return <Badge variant="outline" className="border-success text-success">Low Risk</Badge>
    default:
      return <Badge variant="outline">Unknown</Badge>
  }
}

const getStatusBadge = (status: string) => {
  switch (status) {
    case 'active':
      return <Badge variant="outline" className="border-success text-success">Active</Badge>
    case 'maintenance_due':
      return <Badge variant="outline" className="border-warning text-warning">Maintenance Due</Badge>
    case 'critical':
      return <Badge variant="destructive">Critical</Badge>
    case 'monitoring':
      return <Badge variant="outline">Monitoring</Badge>
    default:
      return <Badge variant="outline">Unknown</Badge>
  }
}

export default function Dashboard() {
  const [searchTerm, setSearchTerm] = useState("")
  const [predictions, setPredictions] = useState<any[]>([])
  const [rulDistribution, setRulDistribution] = useState<any[] | null>(null)
  const [rulComparison, setRulComparison] = useState<any[] | null>(null)
  const [timeSeries, setTimeSeries] = useState<any[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [hasDataset, setHasDataset] = useState(false)

  const filteredPredictions = predictions.filter((prediction) =>
    (prediction.engineId || prediction.id || "")
      .toString()
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  )

  const stats = {
    totalEngines: predictions.length,
    criticalEngines: predictions.filter((p) => p.riskLevel === "high").length,
    avgRUL:
      predictions.length > 0
        ? Math.floor(predictions.reduce((acc, p) => acc + (p.rul || 0), 0) / predictions.length)
        : 0,
    avgConfidence:
      predictions.length > 0
        ? Math.floor(predictions.reduce((acc, p) => acc + (p.confidence || 0), 0) / predictions.length)
        : 0,
  }

  // Fetch data from backend
  const fetchAll = async () => {
    setLoading(true)
    setError(null)
    try {
      const [engRes, compRes, distRes, tsRes] = await Promise.all([
        fetch(`${API_BASE}/api/engine-metrics`),
        fetch(`${API_BASE}/api/predicted-vs-actual`),
        fetch(`${API_BASE}/api/rul-distribution`),
        fetch(`${API_BASE}/api/time-series`),
      ])

      // engine-metrics -> { summary: { total_engines, critical_engines, avg_rul, avg_confidence }, predictions: [] }
      if (!engRes.ok) throw new Error(`engine-metrics ${engRes.status}`)
      const engJson = await engRes.json()
      const engPreds = Array.isArray(engJson.predictions) ? engJson.predictions : []
      const hasData = engPreds.length > 0
      setHasDataset(hasData)
      setPredictions(hasData ? engPreds : [])

      // predicted-vs-actual -> { engine_ids: [], actual_rul: [], predicted_rul: [] }
      if (compRes.ok && hasData) {
        const cjson = await compRes.json()
        if (Array.isArray(cjson.engine_ids) && Array.isArray(cjson.predicted_rul) && Array.isArray(cjson.actual_rul)) {
          const comp = cjson.engine_ids.map((id: string, i: number) => ({ engine: id, predicted: cjson.predicted_rul[i] || 0, actual: cjson.actual_rul[i] || 0 }))
          setRulComparison(comp)
        } else {
          setRulComparison(null)
        }
      } else {
        setRulComparison(null)
      }

      // rul-distribution -> { bins: [], counts: [] }
      if (distRes.ok && hasData) {
        const djson = await distRes.json()
        if (Array.isArray(djson.bins) && Array.isArray(djson.counts)) {
          const dist = djson.bins.map((b: string, i: number) => ({ range: b, count: djson.counts[i] || 0 }))
          setRulDistribution(dist)
        } else {
          setRulDistribution(null)
        }
      } else {
        setRulDistribution(null)
      }

      // time-series -> { engineId, series: [ { cycle, sensor1, ... } ] }
      if (tsRes.ok && hasData) {
        const tjson = await tsRes.json()
        if (Array.isArray(tjson.series)) {
          setTimeSeries(tjson.series)
        } else {
          setTimeSeries(null)
        }
      } else {
        setTimeSeries(null)
      }
    } catch (err: any) {
      console.error("Dashboard data fetch error:", err)
      setError(`Failed to fetch dashboard data: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  // after a successful upload, poll briefly to reflect new data even if backend takes a moment
  const refreshWithShortPolling = async () => {
    await fetchAll()
    let attempts = 0
    while (attempts < 4) {
      attempts += 1
      // if we already have some predictions or time-series, stop polling
      if ((predictions && predictions.length > 0) || (timeSeries && timeSeries.length > 0)) {
        break
      }
      await new Promise((r) => setTimeout(r, 1500))
      await fetchAll()
    }
  }

  useEffect(() => {
    // On page load, ensure dashboard starts empty until a dataset is uploaded
    setHasDataset(false)
    setPredictions([])
    setTimeSeries(null)
    setRulComparison(null)
    setRulDistribution(null)
  }, [])

  return (
    <div className="min-h-screen bg-blue-300 dark:bg-sky-950 py-12">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-12"
        >
          <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
            Engine Health Dashboard
          </h1>
          <p className="mt-6 text-lg leading-8 text-muted-foreground">
            Monitor all your engine predictions and maintenance schedules in one place
          </p>
        </motion.div>

        {/* Upload & Stats */}
        <div className="mb-6 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div className="flex items-center gap-3">
            <input
              id="dataset-upload"
              type="file"
              accept=".csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setUploading(true)
                setError(null)
                try {
                  const fd = new FormData()
                  fd.append("file", file)
                  const res = await fetch(`${API_BASE}/api/ingest-dataset`, { method: 'POST', body: fd })
                  if (!res.ok) throw new Error(`Upload failed: ${res.status}`)
                  await refreshWithShortPolling()
                } catch (err: any) {
                  setError(err.message || 'Upload failed')
                } finally {
                  setUploading(false)
                  // allow re-uploading the same file
                  e.currentTarget.value = ''
                }
              }}
            />
            <label
              htmlFor="dataset-upload"
              className="cursor-pointer inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-teal-400 text-white shadow-md hover:bg-teal-500 active:scale-[0.99] transition-colors"
            >
              <FileText className="h-5 w-5" />
              <span className="font-semibold">Choose File</span>
            </label>
            {uploading && <span className="text-sm text-muted-foreground">Processing dataset...</span>}
          </div>
          {error && <span className="text-sm text-destructive">{error}</span>}
        </div>

        {hasDataset && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 mb-8 "
          >
            <Card className="glass-card dark:bg-sky-900">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Total Engines</p>
                    <p className="text-2xl font-bold text-foreground">{stats.totalEngines}</p>
                  </div>
                  <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                    <TrendingUp className="h-6 w-6 text-primary" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card dark:bg-sky-900">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Critical Engines</p>
                    <p className="text-2xl font-bold text-destructive">{stats.criticalEngines}</p>
                  </div>
                  <div className="h-12 w-12 rounded-lg bg-destructive/10 flex items-center justify-center">
                    <AlertTriangle className="h-6 w-6 text-destructive" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card dark:bg-sky-900">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Avg RUL</p>
                    <p className="text-2xl font-bold text-foreground">{stats.avgRUL}</p>
                    <p className="text-xs text-muted-foreground">cycles</p>
                  </div>
                  <div className="h-12 w-12 rounded-lg bg-success/10 flex items-center justify-center">
                    <Clock className="h-6 w-6 text-success" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card dark:bg-sky-900">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Avg Confidence</p>
                    <p className="text-2xl font-bold text-foreground">{stats.avgConfidence}%</p>
                  </div>
                  <div className="h-12 w-12 rounded-lg bg-accent/10 flex items-center justify-center">
                    <CheckCircle className="h-6 w-6 text-accent" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Charts - stacked vertically */}
        {hasDataset && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="grid grid-cols-1 gap-8 mb-8"
        >
          <TimeSeriesChart data={hasDataset ? timeSeries || undefined : undefined} />
          <RULComparisonChart data={hasDataset ? rulComparison || undefined : undefined} />
          <RULDistributionChart data={hasDataset ? rulDistribution || undefined : undefined} />
        </motion.div>
        )}

        {/* Threshold cards removed */}

        {/* Main Table */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.5 }}
        >
          <Card className="glass-card dark:bg-sky-900">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <CardTitle>Recent Predictions</CardTitle>
                  <CardDescription>
                    Latest engine health predictions and maintenance schedules
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search engines..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10 w-full sm:w-64"
                    />
                  </div>
                  <Button variant="outline" size="sm">
                    <Filter className="mr-2 h-4 w-4" />
                    Filter
                  </Button>
                  <Button variant="outline" size="sm">
                    <Download className="mr-2 h-4 w-4" />
                    Export
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                {hasDataset && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Engine ID</TableHead>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>RUL (cycles)</TableHead>
                      <TableHead>Confidence</TableHead>
                      <TableHead>Risk Level</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {hasDataset && filteredPredictions.map((prediction) => (
                      <TableRow key={prediction.id} className="hover:bg-muted/50">
                        <TableCell className="font-medium">{prediction.engineId}</TableCell>
                        <TableCell className="text-muted-foreground">
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4" />
                            {prediction.timestamp}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-foreground">
                            {prediction.rul}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="text-sm font-medium">{prediction.confidence}%</div>
                            <div className="w-16 bg-muted rounded-full h-1.5">
                              <div 
                                className="bg-primary h-1.5 rounded-full" 
                                style={{ width: `${prediction.confidence}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {getRiskBadge(prediction.riskLevel || prediction.risk_level || 'unknown')}
                        </TableCell>
                        <TableCell>
                          {getStatusBadge(prediction.status || prediction.status_text || 'unknown')}
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem>
                                <RefreshCw className="mr-2 h-4 w-4" />
                                Re-run Prediction
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                Export Data
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}