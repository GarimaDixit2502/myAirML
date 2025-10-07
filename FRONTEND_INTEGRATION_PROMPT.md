# Frontend Integration Implementation Prompt

## **Goal:** 
Integrate the existing React/TypeScript frontend with a live Python backend API to perform real engine health predictions instead of using mock data.

## **File to Modify:** 
`src/pages/Predict.tsx`

## **Current State Analysis:**
The existing `Predict.tsx` file has a sophisticated UI with:
- Two data input sections: Sensor Data and Operational Parameters
- Mock prediction functionality that simulates API calls
- Beautiful card-based layout with animations
- Result display with RUL (Remaining Useful Life), confidence, risk level, and recommendations

## **Backend API Requirements:**
- **Endpoint:** `POST http://localhost:5000/predict`
- **Expected Request Format:**
  ```json
  {
    "features": [550.0, 14.7, 2400, 9000, 0.84, 2.1, 35000, 0.8, 85, 450]
  }
  ```
- **Expected Response Format:**
  ```json
  {
    "prediction": 125.5,
    "confidence": 0.87,
    "risk_level": "medium"
  }
  ```

---

## **Step-by-Step Implementation Instructions:**

### **Step 1: Add Error State Management**
In the existing `Predict` component, add a new state variable for error handling:

```typescript
const [error, setError] = useState<string | null>(null)
```

### **Step 2: Create Data Preparation Function**
Create a helper function to convert the form data into the format expected by the backend API:

```typescript
const prepareFeatureData = (): number[] => {
  // Combine sensor and operational data in the correct order
  const features = [
    parseFloat(sensorData.temperature || '0'),
    parseFloat(sensorData.pressure || '0'),
    parseFloat(sensorData.fanSpeed || '0'),
    parseFloat(sensorData.coreSpeed || '0'),
    parseFloat(sensorData.fuelFlow || '0'),
    parseFloat(sensorData.vibration || '0'),
    parseFloat(operationalData.altitude || '0'),
    parseFloat(operationalData.mach || '0'),
    parseFloat(operationalData.throttle || '0'),
    parseFloat(operationalData.cycles || '0')
  ]
  return features
}
```

### **Step 3: Add Input Validation Function**
Create a validation function to ensure all required fields are filled:

```typescript
const validateInputs = (): boolean => {
  const allSensorFields = sensorFields.every(field => 
    sensorData[field.name] && sensorData[field.name].trim() !== ''
  )
  const allOperationalFields = operationalFields.every(field => 
    operationalData[field.name] && operationalData[field.name].trim() !== ''
  )
  return allSensorFields && allOperationalFields
}
```

### **Step 4: Replace Mock API Call with Real API Integration**
Replace the existing `handlePredict` function with this implementation:

```typescript
const handlePredict = async () => {
  // Reset states
  setError(null)
  setPrediction(null)
  
  // Validate inputs
  if (!validateInputs()) {
    setError('Please fill in all sensor data and operational parameters.')
    return
  }
  
  setIsLoading(true)
  
  try {
    // Prepare the data for the API
    const features = prepareFeatureData()
    const requestBody = { features }
    
    // Make the API call
    const response = await fetch('http://localhost:5000/predict', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    })
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }
    
    const data = await response.json()
    
    // Transform API response to match existing UI expectations
    const transformedPrediction = {
      rul: Math.round(data.prediction),
      confidence: Math.round((data.confidence || 0.85) * 100),
      riskLevel: data.risk_level || 'medium',
      recommendations: generateRecommendations(data.prediction, data.risk_level || 'medium')
    }
    
    setPrediction(transformedPrediction)
    
  } catch (err: any) {
    console.error('Prediction API Error:', err)
    setError(`Prediction failed: ${err.message}. Please ensure the backend server is running on http://localhost:5000`)
  } finally {
    setIsLoading(false)
  }
}
```

### **Step 5: Add Recommendation Generation Function**
Since the backend might not provide recommendations, create a function to generate them based on the prediction:

```typescript
const generateRecommendations = (rul: number, riskLevel: string): string[] => {
  const baseRecommendations: string[] = []
  
  if (rul < 50) {
    baseRecommendations.push('Immediate maintenance required - Schedule inspection within 7 days')
    baseRecommendations.push('Consider engine replacement or major overhaul')
  } else if (rul < 100) {
    baseRecommendations.push('Schedule maintenance inspection within 30 days')
    baseRecommendations.push('Monitor engine performance closely')
  } else {
    baseRecommendations.push('Continue regular maintenance schedule')
    baseRecommendations.push('Monitor for any unusual performance changes')
  }
  
  if (riskLevel === 'high') {
    baseRecommendations.push('Reduce engine load and operating hours')
    baseRecommendations.push('Increase inspection frequency')
  } else if (riskLevel === 'medium') {
    baseRecommendations.push('Monitor temperature and pressure readings closely')
    baseRecommendations.push('Check fuel system efficiency')
  } else {
    baseRecommendations.push('Maintain current operational parameters')
  }
  
  return baseRecommendations
}
```

### **Step 6: Add Error Display in UI**
In the JSX, add error display right after the prediction button and before the results section:

```typescript
{/* Add this after the prediction button */}
{error && (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    className="mt-4"
  >
    <Alert className="border-destructive/50 bg-destructive/10">
      <AlertCircle className="h-4 w-4 text-destructive" />
      <AlertDescription className="text-destructive">
        {error}
      </AlertDescription>
    </Alert>
  </motion.div>
)}
```

### **Step 7: Add Loading State Enhancement**
Update the prediction button to show more detailed loading state:

```typescript
<Button
  onClick={handlePredict}
  disabled={isLoading}
  size="lg"
  className="min-w-48 light:btn-hero dark:bg-white dark:text-blue-900"
>
  {isLoading ? (
    <>
      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
      Analyzing Engine Data...
    </>
  ) : (
    <>
      <Play className="mr-2 h-4 w-4" />
      Run Prediction
    </>
  )}
</Button>
```

### **Step 8: Add Connection Status Indicator**
Add a function to check backend connectivity and display status:

```typescript
const [backendStatus, setBackendStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking')

const checkBackendConnection = async () => {
  try {
    const response = await fetch('http://localhost:5000/health', { 
      method: 'GET',
      timeout: 5000 
    })
    setBackendStatus(response.ok ? 'connected' : 'disconnected')
  } catch {
    setBackendStatus('disconnected')
  }
}

// Add this useEffect to check connection on component mount
useEffect(() => {
  checkBackendConnection()
  const interval = setInterval(checkBackendConnection, 30000) // Check every 30 seconds
  return () => clearInterval(interval)
}, [])
```

### **Step 9: Add Backend Status Display**
Add this status indicator in the CardHeader of the input section:

```typescript
<CardHeader>
  <div className="flex items-center justify-between">
    <div>
      <CardTitle className="flex items-center gap-2">
        <Activity className="h-5 w-5 text-primary" />
        Input Data
      </CardTitle>
      <CardDescription>
        Enter sensor readings and operational parameters for prediction
      </CardDescription>
    </div>
    <div className="flex items-center gap-2 text-sm">
      <div className={`h-2 w-2 rounded-full ${
        backendStatus === 'connected' ? 'bg-green-500' : 
        backendStatus === 'disconnected' ? 'bg-red-500' : 'bg-yellow-500'
      }`} />
      <span className={
        backendStatus === 'connected' ? 'text-green-600' : 
        backendStatus === 'disconnected' ? 'text-red-600' : 'text-yellow-600'
      }>
        {backendStatus === 'connected' ? 'API Connected' : 
         backendStatus === 'disconnected' ? 'API Disconnected' : 'Checking...'}
      </span>
    </div>
  </div>
</CardHeader>
```

---

## **Complete Implementation Checklist:**

### **Prerequisites:**
- [ ] Backend Python API is running on `http://localhost:5000`
- [ ] Backend has `/predict` endpoint that accepts POST requests
- [ ] Backend has `/health` endpoint for status checking (optional but recommended)
- [ ] React development server is running

### **Implementation Steps:**
- [ ] Add error state management
- [ ] Create data preparation function
- [ ] Add input validation function
- [ ] Replace mock API call with real API integration
- [ ] Add recommendation generation function
- [ ] Add error display in UI
- [ ] Enhance loading state
- [ ] Add connection status indicator
- [ ] Add backend status display
- [ ] Test with all required imports

### **Required Imports:**
Ensure these imports are present at the top of the file:
```typescript
import { useState, useEffect } from "react"
// ... other existing imports
```

### **Testing Scenarios:**
1. **Valid Input Test:** Fill all fields with valid numbers and verify prediction works
2. **Empty Field Test:** Leave some fields empty and verify validation message appears
3. **Backend Down Test:** Stop backend server and verify error handling
4. **Invalid Response Test:** Test with malformed backend responses
5. **Network Error Test:** Test with network connectivity issues

### **Expected Behavior After Implementation:**
1. Form validates all required fields before submission
2. Real API call is made to Python backend
3. Loading state shows "Analyzing Engine Data..."
4. Success shows actual prediction from ML model
5. Errors are displayed clearly with actionable messages
6. Backend connection status is visible to user
7. Recommendations are generated based on prediction results

### **Troubleshooting Common Issues:**
1. **CORS Error:** Ensure backend has CORS enabled for `http://localhost:3000` or `http://localhost:8081`
2. **Network Error:** Verify backend is running and accessible
3. **Data Format Error:** Check that features array contains exactly 10 numeric values
4. **Type Errors:** Ensure all form inputs are converted to numbers using `parseFloat()`

---

**Final Verification:**
After implementation, test the complete flow:
1. Start backend server: `python app.py`
2. Start frontend server: `npm run dev`
3. Fill in all form fields with realistic engine data
4. Click "Run Prediction"
5. Verify real prediction results are displayed
6. Test error scenarios (empty fields, backend down, etc.)

This implementation maintains the existing beautiful UI while adding robust API integration, error handling, and user feedback mechanisms.