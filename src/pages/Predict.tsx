import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
	Upload,
	Play,
	AlertCircle,
	CheckCircle,
	TrendingDown,
	Activity,
	Gauge,
	FileText,
	BarChart3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";

export default function Predict() {
	const [isLoading, setIsLoading] = useState(false);
	const [prediction, setPrediction] = useState<any>(null);
	const [sensorData, setSensorData] = useState<Record<string, string>>({});
	const [operationalData, setOperationalData] = useState<
		Record<string, string>
	>({});
	const [error, setError] = useState<string | null>(null);
	const [backendStatus, setBackendStatus] = useState<
		"checking" | "connected" | "disconnected"
	>("checking");
	const [uploadedFile, setUploadedFile] = useState<File | null>(null);
	const [isProcessingFile, setIsProcessingFile] = useState(false);
	const [backendUrl, setBackendUrl] = useState<string>("http://localhost:8000");

	const prepareFeatureData = (): number[] => {
		// Combine sensor and operational data in the correct order
		const features = [
			parseFloat(sensorData.temperature || "0"),
			parseFloat(sensorData.pressure || "0"),
			parseFloat(sensorData.fanSpeed || "0"),
			parseFloat(sensorData.coreSpeed || "0"),
			parseFloat(sensorData.fuelFlow || "0"),
			parseFloat(sensorData.vibration || "0"),
			parseFloat(operationalData.altitude || "0"),
			parseFloat(operationalData.mach || "0"),
			parseFloat(operationalData.throttle || "0"),
			parseFloat(operationalData.cycles || "0"),
		];
		return features;
	};

	const validateInputs = (): boolean => {
		// Check if we have all required sensor data
		const requiredSensorFields = [
			"temperature",
			"pressure",
			"fanSpeed",
			"coreSpeed",
			"fuelFlow",
			"vibration",
		];
		const allSensorFields = requiredSensorFields.every(
			(field) => sensorData[field] && sensorData[field].trim() !== ""
		);

		// Check if we have all required operational data
		const requiredOperationalFields = [
			"altitude",
			"mach",
			"throttle",
			"cycles",
		];
		const allOperationalFields = requiredOperationalFields.every(
			(field) => operationalData[field] && operationalData[field].trim() !== ""
		);

		return allSensorFields && allOperationalFields;
	};

	const generateRecommendations = (
		rul: number,
		riskLevel: string
	): string[] => {
		const baseRecommendations: string[] = [];

		if (rul < 50) {
			baseRecommendations.push(
				"Immediate maintenance required - Schedule inspection within 7 days"
			);
			baseRecommendations.push("Consider engine replacement or major overhaul");
		} else if (rul < 100) {
			baseRecommendations.push(
				"Schedule maintenance inspection within 30 days"
			);
			baseRecommendations.push("Monitor engine performance closely");
		} else {
			baseRecommendations.push("Continue regular maintenance schedule");
			baseRecommendations.push("Monitor for any unusual performance changes");
		}

		if (riskLevel === "high") {
			baseRecommendations.push("Reduce engine load and operating hours");
			baseRecommendations.push("Increase inspection frequency");
		} else if (riskLevel === "medium") {
			baseRecommendations.push(
				"Monitor temperature and pressure readings closely"
			);
			baseRecommendations.push("Check fuel system efficiency");
		} else {
			baseRecommendations.push("Maintain current operational parameters");
		}

		return baseRecommendations;
	};

	const checkBackendConnection = async () => {
		try {
			console.log(
				"Checking backend connection to http://localhost:5001/health..."
			);

			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

			const response = await fetch("http://localhost:5001/health", {
				method: "GET",
				headers: {
					"Content-Type": "application/json",
				},
				signal: controller.signal,
			});

			clearTimeout(timeoutId);

			if (response.ok) {
				console.log("Backend connected successfully!");
				const data = await response.json();
				console.log("Backend response:", data);
				setBackendStatus("connected");
				setBackendUrl("http://localhost:5001");
			} else {
				console.log(`Backend responded with status: ${response.status}`);
				setBackendStatus("disconnected");
			}
		} catch (error: any) {
			console.error("Backend connection check failed:", error.message);
			if (error.name === "AbortError") {
				console.log("Connection check timed out");
			}
			setBackendStatus("disconnected");
		}
	};

	const handleFileUpload = async (
		event: React.ChangeEvent<HTMLInputElement>
	) => {
		const file = event.target.files?.[0];
		if (!file) return;

		if (!file.name.toLowerCase().endsWith(".csv")) {
			setError("Please upload a CSV file only.");
			return;
		}

		setUploadedFile(file);
		setIsProcessingFile(true);
		setError(null);

		try {
			const text = await file.text();
			const lines = text.split("\n").filter((line) => line.trim());

			if (lines.length < 2) {
				throw new Error(
					"CSV file must have at least a header row and one data row"
				);
			}

			// Parse the CSV (assuming first row is headers, second row is data)
			const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
			const values = lines[1].split(",").map((v) => v.trim());

			// Map CSV columns to our expected fields
			const csvMapping: Record<string, string> = {
				temperature: "temperature",
				temp: "temperature",
				pressure: "pressure",
				fan_speed: "fanSpeed",
				fanspeed: "fanSpeed",
				"fan speed": "fanSpeed",
				core_speed: "coreSpeed",
				corespeed: "coreSpeed",
				"core speed": "coreSpeed",
				fuel_flow: "fuelFlow",
				fuelflow: "fuelFlow",
				"fuel flow": "fuelFlow",
				vibration: "vibration",
				altitude: "altitude",
				mach: "mach",
				mach_number: "mach",
				"mach number": "mach",
				throttle: "throttle",
				throttle_setting: "throttle",
				"throttle setting": "throttle",
				cycles: "cycles",
				engine_cycles: "cycles",
				"engine cycles": "cycles",
			};

			// Reset data
			setSensorData({});
			setOperationalData({});

			// Parse and populate data
			headers.forEach((header, index) => {
				const fieldName = csvMapping[header];
				if (fieldName && values[index]) {
					if (
						[
							"temperature",
							"pressure",
							"fanSpeed",
							"coreSpeed",
							"fuelFlow",
							"vibration",
						].includes(fieldName)
					) {
						setSensorData((prev) => ({ ...prev, [fieldName]: values[index] }));
					} else if (
						["altitude", "mach", "throttle", "cycles"].includes(fieldName)
					) {
						setOperationalData((prev) => ({
							...prev,
							[fieldName]: values[index],
						}));
					}
				}
			});

			// Data has been populated from CSV
		} catch (err: any) {
			setError(`Failed to process CSV file: ${err.message}`);
		} finally {
			setIsProcessingFile(false);
		}
	};

	// Add useEffect to check connection on component mount
	useEffect(() => {
		checkBackendConnection();
		const interval = setInterval(checkBackendConnection, 30000); // Check every 30 seconds
		return () => clearInterval(interval);
	}, []);

	const handlePredict = async () => {
		// Reset states
		setError(null);
		setPrediction(null);

		// Validate inputs
		if (!validateInputs()) {
			setError(
				"Please upload a valid CSV file with all required sensor data and operational parameters."
			);
			return;
		}

		setIsLoading(true);

		try {
			// Prepare the data for the API
			const features = prepareFeatureData();
			const requestBody = { features };

			console.log("Sending prediction request:", {
				url: `${backendUrl}/predict`,
				features: features,
				featureCount: features.length,
			});

			// Make the API call
			const response = await fetch(`${backendUrl}/predict`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(requestBody),
			});

			if (!response.ok) {
				let errorMessage = `HTTP error! status: ${response.status}`;
				try {
					const errorData = await response.json();
					if (errorData.error) {
						errorMessage = errorData.error;
					} else if (errorData.message) {
						errorMessage = errorData.message;
					}
					console.error("Backend error details:", errorData);
				} catch (parseError) {
					console.error("Could not parse error response:", parseError);
				}
				throw new Error(errorMessage);
			}

			const data = await response.json();
			console.log("Prediction response:", data);

			// Transform API response to match existing UI expectations
			const transformedPrediction = {
				rul: Math.round(data.prediction),
				confidence: Math.round((data.confidence || 0.85) * 100),
				riskLevel: data.risk_level || "medium",
				recommendations: generateRecommendations(
					data.prediction,
					data.risk_level || "medium"
				),
			};

			setPrediction(transformedPrediction);
		} catch (err: any) {
			console.error("Prediction API Error:", err);

			let errorMessage = err.message || "Unknown error occurred";

			// Provide specific guidance for common errors
			if (
				errorMessage.includes("XGBModel") &&
				errorMessage.includes("gpu_id")
			) {
				errorMessage = `Model configuration error: ${errorMessage}. This appears to be a backend issue with XGBoost GPU settings. Please check your backend model configuration.`;
			} else if (
				errorMessage.includes("Failed to fetch") ||
				errorMessage.includes("NetworkError")
			) {
				errorMessage = `Network error: Cannot connect to backend server at ${backendUrl}. Please ensure the backend server is running.`;
			} else if (errorMessage.includes("Internal server error")) {
				errorMessage = `Backend error: ${errorMessage}. Please check the backend server logs for more details.`;
			}

			setError(`Prediction failed: ${errorMessage}`);
		} finally {
			setIsLoading(false);
		}
	};

	const getRiskColor = (level: string) => {
		switch (level) {
			case "high":
				return "text-destructive";
			case "medium":
				return "text-warning";
			case "low":
				return "text-success";
			default:
				return "text-muted-foreground";
		}
	};

	const getRiskBg = (level: string) => {
		switch (level) {
			case "high":
				return "bg-destructive/10 border-destructive/20";
			case "medium":
				return "bg-warning/10 border-warning/20";
			case "low":
				return "bg-success/10 border-success/20";
			default:
				return "bg-muted/10";
		}
	};

	return (
		<div className="min-h-screen bg-blue-300 dark:bg-sky-950 py-12">
			<div className="mx-auto max-w-6xl px-6 lg:px-8">
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.6 }}
					className="text-center mb-12">
					<h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
						Engine Health Prediction
					</h1>
					<p className="mt-6 text-2xl leading-8 text-muted-foreground max-w-3xl mx-auto">
						Upload a CSV file with your engine sensor data and operational
						parameters to get AI-powered predictions of remaining useful life
					</p>
				</motion.div>

				<div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
					{/* Input Section */}
					<motion.div
						initial={{ opacity: 0, x: -20 }}
						animate={{ opacity: 1, x: 0 }}
						transition={{ duration: 0.6, delay: 0.2 }}
						className="lg:col-span-2">
						<Card className="glass-card dark:bg-sky-900 w-[700px] h-[900px] gap-6">
							<CardHeader>
								<div className="flex items-center justify-between">
									<div>
										<CardTitle className="flex items-center gap-2">
											<Activity className="h-5 w-5 text-primary" />
											Input Data
										</CardTitle>
										<CardDescription>
											Upload a CSV file with sensor readings and operational
											parameters for prediction
										</CardDescription>
									</div>
									<div className="flex items-center gap-2 text-sm">
										<div
											className={`h-2 w-2 rounded-full ${
												backendStatus === "connected"
													? "bg-green-500"
													: backendStatus === "disconnected"
													? "bg-red-500"
													: "bg-yellow-500"
											}`}
										/>
										<span
											className={
												backendStatus === "connected"
													? "text-green-600"
													: backendStatus === "disconnected"
													? "text-red-600"
													: "text-yellow-600"
											}>
											{backendStatus === "connected"
												? "API Connected"
												: backendStatus === "disconnected"
												? "API Disconnected"
												: "Checking..."}
										</span>
										<Button
											variant="ghost"
											size="sm"
											onClick={checkBackendConnection}
											className="h-6 px-2 text-xs">
											Test
										</Button>
									</div>
								</div>
							</CardHeader>
							<CardContent>
								<div className="space-y-6 mt-6">
									<div className="border-2 border-dashed border-border rounded-lg p-12 text-center">
										<Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
										<h3 className="text-lg font-semibold text-foreground mb-2">
											Upload CSV File
										</h3>
										<p className="text-muted-foreground mb-4">
											Upload a CSV file with sensor readings and operational
											parameters
										</p>
										<div className="space-y-4">
											<input
												type="file"
												accept=".csv"
												onChange={handleFileUpload}
												disabled={isProcessingFile}
												className="hidden"
												id="csv-upload"
											/>
											<label htmlFor="csv-upload">
												<Button
													variant="outline"
													disabled={isProcessingFile}
													asChild>
													<span className="cursor-pointer">
														{isProcessingFile ? (
															<>
																<div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2" />
																Processing...
															</>
														) : (
															<>
																<FileText className="mr-2 h-4 w-4" />
																Choose File
															</>
														)}
													</span>
												</Button>
											</label>
											{uploadedFile && (
												<p className="text-sm text-muted-foreground">
													Uploaded: {uploadedFile.name}
												</p>
											)}
										</div>
										<div className="mt-6 text-left">
											<h4 className="text-sm font-medium text-foreground mb-2">
												Expected CSV Format:
											</h4>
											<div className="text-xs text-muted-foreground bg-muted p-3 rounded-md">
												<div className="mb-2">Headers (first row):</div>
												<code>
													temperature,pressure,fan_speed,core_speed,fuel_flow,vibration,altitude,
													mach,throttle,cycles
												</code>
												<div className="mt-2 mb-2">
													Example data (second row):
												</div>
												<code>
													550.0,14.7,2400,9000,0.84,2.1,35000,0.8,85,450
												</code>
											</div>
										</div>
									</div>
								</div>

								<div className="mt-8 flex justify-center ">
									<Button
										onClick={handlePredict}
										disabled={isLoading}
										size="lg"
										className=" min-w-48 light:btn-hero  dark:bg-white dark:text-blue-900">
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
								</div>

								{/* Add error display after the prediction button */}
								{error && (
									<motion.div
										initial={{ opacity: 0, y: 10 }}
										animate={{ opacity: 1, y: 0 }}
										className="mt-4">
										<Alert className="border-destructive/50 bg-destructive/10">
											<AlertCircle className="h-4 w-4 text-destructive" />
											<AlertDescription className="text-destructive">
												<div className="space-y-2">
													<p>{error}</p>
													{error.includes("XGBModel") && (
														<div className="mt-2 p-2 bg-destructive/5 rounded text-sm">
															<p className="font-medium">
																Troubleshooting Tips:
															</p>
															<ul className="list-disc list-inside mt-1 space-y-1">
																<li>
																	Check if your backend model was trained with
																	GPU settings
																</li>
																<li>Verify XGBoost version compatibility</li>
																<li>
																	Try retraining the model without GPU-specific
																	parameters
																</li>
																<li>
																	Check backend server logs for detailed error
																	information
																</li>
															</ul>
														</div>
													)}
												</div>
											</AlertDescription>
										</Alert>
									</motion.div>
								)}
							</CardContent>
						</Card>
					</motion.div>

					{/* Results Section */}
					<motion.div
						initial={{ opacity: 0, x: 20 }}
						animate={{ opacity: 1, x: 0 }}
						transition={{ duration: 0.6, delay: 0.4 }}
						className="space-y-6">
						{prediction ? (
							<>
								{/* Main Prediction Card */}
								<Card className={`  ${getRiskBg(prediction.riskLevel)}`}>
									<CardHeader>
										<CardTitle className="flex items-center gap-2 ">
											<Gauge className="h-5 w-5 text-primary" />
											Prediction Results
										</CardTitle>
									</CardHeader>
									<CardContent className="space-y-6">
										<div className="text-center">
											<div className="text-4xl font-bold text-foreground mb-2">
												{prediction.rul} cycles
											</div>
											<div className="text-lg text-white">
												Remaining Useful Life
											</div>
										</div>

										<div className="space-y-3">
											<div className="flex justify-between text-sm">
												<span className="text-white">Confidence</span>
												<span className="font-medium">
													{prediction.confidence}%
												</span>
											</div>
											<Progress value={prediction.confidence} className="h-2" />
										</div>

										<Alert className={getRiskBg(prediction.riskLevel)}>
											<AlertCircle className="h-4 w-4" />
											<AlertDescription
												className={getRiskColor(prediction.riskLevel)}>
												Risk Level:{" "}
												<strong className="capitalize">
													{prediction.riskLevel}
												</strong>
											</AlertDescription>
										</Alert>
									</CardContent>
								</Card>

								{/* Recommendations Card */}
								<Card className="glass-card dark:bg-sky-900">
									<CardHeader>
										<CardTitle className="flex items-center gap-2">
											<CheckCircle className="h-5 w-5 text-success" />
											Recommendations
										</CardTitle>
									</CardHeader>
									<CardContent>
										<ul className="space-y-3">
											{prediction.recommendations.map(
												(rec: string, index: number) => (
													<li
														key={index}
														className="flex items-start gap-2 text-sm">
														<div className="h-1.5 w-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
														<span className="dark:text-white">{rec}</span>
													</li>
												)
											)}
										</ul>
									</CardContent>
								</Card>

								{/* Performance Metrics */}
								<Card className="glass-card dark:bg-sky-900">
									<CardHeader>
										<CardTitle className="flex items-center gap-2">
											<BarChart3 className="h-5 w-5 text-accent" />
											Key Metrics
										</CardTitle>
									</CardHeader>
									<CardContent className="space-y-4">
										<div className="flex justify-between items-center">
											<span className="text-sm dark:text-white">
												Health Score
											</span>
											<span className="font-semibold text-foreground">
												{Math.floor((prediction.rul / 200) * 100)}%
											</span>
										</div>
										<div className="flex justify-between items-center">
											<span className="text-sm dark:text-white">
												Time to Service
											</span>
											<span className="font-semibold text-foreground">
												{Math.floor(prediction.rul / 10)} days
											</span>
										</div>
										<div className="flex justify-between items-center">
											<span className="text-sm dark:text-white">
												Degradation Rate
											</span>
											<span className="font-semibold text-foreground flex items-center gap-1">
												<TrendingDown className="h-3 w-3" />
												0.3%/cycle
											</span>
										</div>
									</CardContent>
								</Card>
							</>
						) : (
							<Card className="glass-card dark:bg-sky-900">
								<CardContent className="p-12 text-center">
									<Gauge className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
									<h3 className="text-lg font-semibold text-foreground mb-2">
										Ready for Prediction
									</h3>
									<p className="text-muted-foreground">
										Enter your engine data and click "Run Prediction" to get
										AI-powered insights
									</p>
								</CardContent>
							</Card>
						)}
					</motion.div>
				</div>
			</div>
		</div>
	);
}
