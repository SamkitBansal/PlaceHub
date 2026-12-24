import { useEffect, useState } from "react";
import axios from "axios";

function App() {
  const [message, setMessage] = useState("Connecting...");

  useEffect(() => {
    axios
      .get("http://localhost:5000/api/health")
      .then((res) => {
        setMessage(res.data.message);
      })
      .catch(() => {
        setMessage("Backend connection failed");
      });
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-5xl font-bold text-white">
          PlacementHub
        </h1>

        <p className="mt-4 text-slate-400">
          Intelligent Job Application Tracker
        </p>

        <p className="mt-6 text-green-400">
          {message}
        </p>
      </div>
    </div>
  );
}

export default App;