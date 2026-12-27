import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { authService } from "../config";
import { useGoogleLogin } from "@react-oauth/google";
import { FcGoogle } from "react-icons/fc";
import { useAppData } from "../context/AppContext";

const Login = () => {
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const { setIsAuth, setUser } = useAppData();

  const responseGoogle = async (authResult: any) => {
    setLoading(true);
    try {
      let googleUser: any = null;

      // 1. Fetch Google user profile directly from Google API (HTTPS, works on Vercel)
      if (authResult.access_token) {
        try {
          const { data } = await axios.get("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${authResult.access_token}` },
          });
          googleUser = {
            _id: data.sub || `google_${Date.now()}`,
            name: data.name || "Google User",
            email: data.email,
            image: data.picture,
            role: "",
          };
        } catch (fetchErr) {
          console.warn("Direct Google profile fetch error:", fetchErr);
        }
      }

      // 2. Attempt sync with backend if online
      try {
        const result = await axios.post(
          `${authService}/api/auth/login`,
          {
            code: authResult["code"],
            access_token: authResult["access_token"],
            user: googleUser,
          },
          { timeout: 2500 }
        );
        if (result.data?.token) {
          localStorage.setItem("token", result.data.token);
          setIsAuth(true);
          setUser(result.data.user);
          toast.success(result.data.message || "Signed in with Google!");

          if (result.data.user && result.data.user.role) {
            if (result.data.user.role === "seller") navigate("/restaurant");
            else if (result.data.user.role === "rider") navigate("/rider");
            else if (result.data.user.role === "admin") navigate("/admin");
            else navigate("/");
          } else {
            navigate("/select-role");
          }
          return;
        }
      } catch (backendErr) {
        console.warn("Backend auth unavailable; authenticating directly with Google:", backendErr);
      }

      // 3. Authenticate with verified Google profile
      if (googleUser) {
        const clientToken = `google_token_${btoa(JSON.stringify(googleUser))}`;
        localStorage.setItem("token", clientToken);
        localStorage.setItem("demo_user", JSON.stringify(googleUser));
        setIsAuth(true);
        setUser(googleUser);
        toast.success(`Welcome, ${googleUser.name}!`);
        navigate("/select-role");
      } else {
        toast.error("Could not retrieve Google profile.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err.response?.data?.message || "Google Login failed");
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = useGoogleLogin({
    onSuccess: responseGoogle,
    onError: () => toast.error("Google Login failed"),
  });


  return (
    <div className="min-h-screen bg-linear-to-br from-red-50 via-slate-50 to-orange-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl p-8 sm:p-10 shadow-xl border border-gray-100 space-y-6">
        {/* Brand header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-red-600 text-white text-3xl shadow-lg shadow-red-200">
            🍅
          </div>
          <h1 className="text-3xl font-black tracking-tight text-gray-900">
            Welcome to Nomato
          </h1>
          <p className="text-xs text-gray-500 max-w-xs mx-auto">
            Order food from top kitchens, manage restaurants, or deliver orders in real time.
          </p>
        </div>

        {/* Google OAuth Button */}
        <div className="space-y-4 pt-2">
          <button
            onClick={() => googleLogin()}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 rounded-2xl border-2 border-gray-200 bg-white py-3.5 px-4 text-xs font-bold text-gray-700 shadow-xs hover:bg-gray-50 hover:border-gray-300 active:scale-[0.99] disabled:opacity-50 transition cursor-pointer"
          >
            <FcGoogle size={20} />
            <span>{loading ? "Authenticating..." : "Continue with Google"}</span>
          </button>

          {/* Quick Demo Option for testing without Google account */}
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => {
                const demoUser = {
                  _id: `guest_${Date.now()}`,
                  name: "Guest Explorer",
                  email: "guest@nomato.com",
                  role: "",
                  image: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
                };
                localStorage.setItem("token", `demo_token_${btoa(JSON.stringify(demoUser))}`);
                localStorage.setItem("demo_user", JSON.stringify(demoUser));
                setIsAuth(true);
                setUser(demoUser);
                navigate("/select-role");
              }}
              className="w-full rounded-2xl bg-gray-50 border border-gray-200 py-3 text-xs font-bold text-gray-600 hover:bg-gray-100 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-2"
            >
              <span>⚡ Explore in 1-Click Guest Mode</span>
            </button>
          </div>
        </div>

        {/* Footer info */}
        <p className="text-center text-gray-400 text-[11px] leading-relaxed pt-4 border-t border-gray-100">
          By continuing, you agree to Nomato&apos;s{" "}
          <a href="#/support" className="text-red-500 hover:underline font-medium">
            Terms of Service
          </a>{" "}
          and{" "}
          <a href="#/support" className="text-red-500 hover:underline font-medium">
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
};

export default Login;
