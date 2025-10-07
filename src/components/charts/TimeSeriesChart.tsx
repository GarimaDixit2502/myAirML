import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type SeriesPoint = { cycle: number; [key: string]: number }

export default function TimeSeriesChart({ data }: { data?: SeriesPoint[] }) {
  const sensorData = (data && data.length ? data : []) as SeriesPoint[]
  // Determine up to four sensor keys to show besides 'cycle'
  const sensorKeys = Object.keys(sensorData[0] || {}).filter(k => k !== 'cycle').slice(0, 4)
  return (
    <Card className="glass-card dark:bg-sky-900">
      <CardHeader>
        <CardTitle>Time-Series Sensor Data</CardTitle>
        <CardDescription className="text-white">
          Engine sensor degradation over operational cycles
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sensorData}>
              <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
              <XAxis 
                dataKey="cycle"
                tick={{ fill: 'currentColor' }}
                label={{ value: 'Operational Cycles', position: 'insideBottom', offset: -5  ,fill: 'currentColor' }}
              />
              <YAxis tick={{ fill: 'currentColor' }} label={{ value: 'Sensor Values', angle: -90, position: 'insideLeft',fill: 'currentColor' }} />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: 'hsl(var(--card))', 
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '8px',
                   fill: 'currentColor'
                
                }}
              />
              <Legend />
              {sensorKeys.map((key, idx) => (
                <Line
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={idx === 0 ? 'hsl(var(--primary))' : idx === 1 ? 'hsl(var(--accent))' : idx === 2 ? 'hsl(var(--success))' : 'hsl(var(--warning))'}
                  strokeWidth={2}
                  name={key}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}