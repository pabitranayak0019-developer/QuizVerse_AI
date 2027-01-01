(() => {
  "use strict";

  const SAMPLE_QUIZ = {
    category: "B.Tech & Computer Science",
    subject: "Computer Science Fundamentals (Sample)",
    difficulty: "Medium",
    timer: 30,
    questions: [
      {
        id: 1,
        question: "Which data structure operates on the LIFO (Last In, First Out) principle?",
        options: ["Queue", "Stack", "Linked List", "Heap"],
        correctIndex: 1,
        explanation: "A Stack pushes and pops elements from the top, making the last element inserted the first one removed."
      },
      {
        id: 2,
        question: "What is the average time complexity of searching for a key in a hash table?",
        options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
        correctIndex: 0,
        explanation: "With a good hash function and low load factor, hash tables achieve constant O(1) average lookup time."
      },
      {
        id: 3,
        question: "Which HTTP status code indicates that a request succeeded and a new resource was created?",
        options: ["200 OK", "201 Created", "204 No Content", "400 Bad Request"],
        correctIndex: 1,
        explanation: "HTTP 201 Created signals that the request was fulfilled and resulted in one or more new resources."
      },
      {
        id: 4,
        question: "In SQL, which clause is used to filter groups created by GROUP BY?",
        options: ["WHERE", "ORDER BY", "HAVING", "DISTINCT"],
        correctIndex: 2,
        explanation: "HAVING filters aggregated groups after GROUP BY, whereas WHERE filters individual rows beforehand."
      },
      {
        id: 5,
        question: "Which protocol secures HTTP communication over the internet using encryption?",
        options: ["FTP", "SMTP", "TLS/SSL (HTTPS)", "SNMP"],
        correctIndex: 2,
        explanation: "HTTPS wraps HTTP traffic inside TLS/SSL encryption to protect confidentiality and integrity."
      }
    ]
  };

  const state = {
    quiz: null,
    currentIndex: 0,
    answers: [],
    timerInterval: null,
    secondsLeft: 30,
    startedAt: 0,
    isGenerating: false
  };

  const $ = (id) => document.getElementById(id);

  function showToast(message, type = "info") {
    const container = $("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3800);
  }

  function initIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  // Lightweight Three.js 3D Particle Field & Ring
  function initThreeBackground() {
    const canvas = $("bg-canvas");
    if (!window.THREE || !canvas) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 26;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

    // Particles
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) {
      positions[i] = (Math.random() - 0.5) * 60;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0x8b5cf6, size: 0.18, transparent: true, opacity: 0.65 });
    const particles = new THREE.Points(geo, mat);
    scene.add(particles);

    // Subtle 3D glowing wireframe sphere
    const sphereGeo = new THREE.IcosahedronGeometry(9, 1);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      wireframe: true,
      transparent: true,
      opacity: 0.11
    });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    sphere.position.set(12, 2, -6);
    scene.add(sphere);

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", onResize);

    const animate = () => {
      requestAnimationFrame(animate);
      particles.rotation.y += 0.0007;
      particles.rotation.x += 0.0003;
      sphere.rotation.y -= 0.0018;
      sphere.rotation.x += 0.001;
      renderer.render(scene, camera);
    };
    animate();
  }

  // 3D Card Tilt Effect
  function initTiltCards() {
    document.querySelectorAll(".tilt-card").forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-4px)`;
      });
      card.addEventListener("mouseleave", () => {
        card.style.transform = "";
      });
    });
  }

  // Theme Toggle
  function initTheme() {
    const saved = localStorage.getItem("quizverse-theme") || "dark";
    document.documentElement.setAttribute("data-theme", saved);
    updateThemeIcon(saved);

    $("theme-toggle").addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("quizverse-theme", next);
      updateThemeIcon(next);
    });
  }

  function updateThemeIcon(theme) {
    const btn = $("theme-toggle");
    btn.innerHTML = theme === "dark" ? '<i data-lucide="sun"></i>' : '<i data-lucide="moon"></i>';
    initIcons();
  }

  // Mobile Menu & Navigation
  function initNavigation() {
    const menuBtn = $("mobile-menu-btn");
    const navLinks = $("nav-links");
    const links = navLinks.querySelectorAll(".nav-link");

    menuBtn.addEventListener("click", () => {
      const open = navLinks.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
    });

    links.forEach((a) => {
      a.addEventListener("click", () => {
        links.forEach((item) => item.classList.remove("active"));
        a.classList.add("active");
        navLinks.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });

    // Category cards select & scroll to generator
    document.querySelectorAll(".category-card").forEach((card) => {
      const selectCategory = () => {
        const cat = card.dataset.category;
        $("category-select").value = cat;
        if (!$("subject-input").value.trim()) {
          $("subject-input").value = cat;
        }
        $("generator").scrollIntoView({ behavior: "smooth" });
        showToast(`Selected category: ${cat}`, "success");
      };
      card.addEventListener("click", selectCategory);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectCategory();
        }
      });
    });
  }

  // Generate Quiz via Python Flask API
  async function handleGenerateSubmit(e) {
    e.preventDefault();
    if (state.isGenerating) return;

    const category = $("category-select").value;
    const subject = $("subject-input").value.trim();
    const difficulty = $("difficulty-select").value;
    const question_count = Number($("count-select").value);
    const timer = Number($("timer-select").value);

    if (!subject || subject.length < 2) {
      showToast("Please enter a subject or topic (at least 2 characters).", "error");
      $("subject-input").focus();
      return;
    }

    state.isGenerating = true;
    $("generate-btn").disabled = true;
    $("loading-panel").classList.remove("hidden");
    $("quiz-section").classList.add("hidden");
    $("results-section").classList.add("hidden");

    try {
      const res = await fetch("/api/generate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, subject, difficulty, question_count, timer })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate quiz. Please try again.");
      }

      startQuiz(data);
      showToast("Quiz generated successfully!", "success");
    } catch (err) {
      showToast(err.message || "Network error while generating quiz.", "error");
    } finally {
      state.isGenerating = false;
      $("generate-btn").disabled = false;
      $("loading-panel").classList.add("hidden");
    }
  }

  // Quiz Runner
  function startQuiz(quizData) {
    state.quiz = quizData;
    state.currentIndex = 0;
    state.answers = new Array(quizData.questions.length).fill(null);
    state.startedAt = Date.now();

    $("quiz-badge-cat").textContent = quizData.category;
    $("quiz-badge-diff").textContent = quizData.difficulty;
    $("results-section").classList.add("hidden");
    $("quiz-section").classList.remove("hidden");
    $("quiz-section").scrollIntoView({ behavior: "smooth" });

    renderQuestion();
  }

  function renderQuestion() {
    clearInterval(state.timerInterval);
    const q = state.quiz.questions[state.currentIndex];
    const total = state.quiz.questions.length;

    $("question-counter").textContent = `Question ${state.currentIndex + 1} of ${total}`;
    $("progress-fill").style.width = `${((state.currentIndex + 1) / total) * 100}%`;
    $("question-text").textContent = q.question;

    const list = $("options-list");
    list.innerHTML = "";
    const letters = ["A", "B", "C", "D"];

    q.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn" + (state.answers[state.currentIndex] === idx ? " selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(state.answers[state.currentIndex] === idx));
      btn.innerHTML = `<span class="option-letter">${letters[idx]}</span><span>${escapeHtml(opt)}</span>`;
      btn.addEventListener("click", () => selectAnswer(idx));
      list.appendChild(btn);
    });

    $("prev-btn").disabled = state.currentIndex === 0;
    const isLast = state.currentIndex === total - 1;
    $("next-btn").classList.toggle("hidden", isLast);
    $("submit-quiz-btn").classList.toggle("hidden", !isLast);

    startTimer();
  }

  function selectAnswer(idx) {
    state.answers[state.currentIndex] = idx;
    document.querySelectorAll(".option-btn").forEach((btn, i) => {
      const selected = i === idx;
      btn.classList.toggle("selected", selected);
      btn.setAttribute("aria-checked", String(selected));
    });
  }

  function startTimer() {
    state.secondsLeft = state.quiz.timer;
    const secEl = $("timer-seconds");
    const pill = $("timer-display");
    secEl.textContent = String(state.secondsLeft);
    pill.classList.remove("warning");

    state.timerInterval = setInterval(() => {
      state.secondsLeft -= 1;
      secEl.textContent = String(Math.max(0, state.secondsLeft));
      if (state.secondsLeft <= 5) {
        pill.classList.add("warning");
      }
      if (state.secondsLeft <= 0) {
        clearInterval(state.timerInterval);
        if (state.currentIndex < state.quiz.questions.length - 1) {
          state.currentIndex += 1;
          showToast("Time's up! Moving to the next question.", "info");
          renderQuestion();
        } else {
          showToast("Time's up! Submitting your quiz.", "info");
          finishQuiz();
        }
      }
    }, 1000);
  }

  function finishQuiz() {
    clearInterval(state.timerInterval);
    $("confirm-modal").classList.add("hidden");

    const questions = state.quiz.questions;
    const total = questions.length;
    let correct = 0;

    questions.forEach((q, idx) => {
      if (state.answers[idx] === q.correctIndex) correct += 1;
    });

    const incorrect = total - correct;
    const accuracy = Math.round((correct / total) * 100);
    const timeTaken = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));

    $("res-accuracy").textContent = `${accuracy}%`;
    $("res-score").textContent = `${correct} / ${total}`;
    $("res-correct").textContent = String(correct);
    $("res-incorrect").textContent = String(incorrect);
    $("res-time").textContent = `${timeTaken}s`;

    let message = "Keep Exploring!";
    if (accuracy >= 85) message = "Outstanding Mastery!";
    else if (accuracy >= 65) message = "Great Job!";
    else if (accuracy >= 45) message = "Solid Effort!";
    $("res-message").textContent = message;

    // Animate SVG circular gauge
    const circumference = 326.7;
    const offset = circumference - (accuracy / 100) * circumference;
    requestAnimationFrame(() => {
      $("gauge-fill").style.strokeDashoffset = String(offset);
    });

    // Populate Review List
    const review = $("review-list");
    review.innerHTML = "";
    questions.forEach((q, idx) => {
      const userIdx = state.answers[idx];
      const isRight = userIdx === q.correctIndex;
      const item = document.createElement("div");
      item.className = `review-item glass-card ${isRight ? "" : "wrong"}`;
      item.innerHTML = `
        <h4>${idx + 1}. ${escapeHtml(q.question)}</h4>
        <div class="review-meta">
          <span>Your answer: <strong>${userIdx !== null ? escapeHtml(q.options[userIdx]) : "Not answered"}</strong></span>
          <span>Correct answer: <strong>${escapeHtml(q.options[q.correctIndex])}</strong></span>
          <span>${escapeHtml(q.explanation || "")}</span>
        </div>
      `;
      review.appendChild(item);
    });

    $("quiz-section").classList.add("hidden");
    $("results-section").classList.remove("hidden");
    $("results-section").scrollIntoView({ behavior: "smooth" });
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // Bind Events
  function initQuizControls() {
    $("generator-form").addEventListener("submit", handleGenerateSubmit);
    $("sample-quiz-btn").addEventListener("click", () => {
      startQuiz(SAMPLE_QUIZ);
      showToast("Sample quiz loaded for UI testing!", "success");
    });

    $("prev-btn").addEventListener("click", () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        renderQuestion();
      }
    });

    $("next-btn").addEventListener("click", () => {
      if (state.currentIndex < state.quiz.questions.length - 1) {
        state.currentIndex += 1;
        renderQuestion();
      }
    });

    const confirmModal = $("confirm-modal");

    $("submit-quiz-btn").addEventListener("click", () => {
      const unanswered = state.answers.filter((a) => a === null).length;
      $("confirm-text").textContent =
        unanswered > 0
          ? `You have ${unanswered} unanswered question(s). Submit anyway?`
          : "Are you sure you want to submit your quiz and see your results?";
      confirmModal.classList.remove("hidden");
    });

    $("cancel-submit-btn").addEventListener("click", () => confirmModal.classList.add("hidden"));
    $("confirm-submit-btn").addEventListener("click", finishQuiz);

    confirmModal.addEventListener("click", (e) => {
      if (e.target === confirmModal) confirmModal.classList.add("hidden");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !confirmModal.classList.contains("hidden")) {
        confirmModal.classList.add("hidden");
      }
    });

    $("retake-btn").addEventListener("click", () => {
      if (state.quiz) startQuiz(state.quiz);
    });

    $("new-quiz-btn").addEventListener("click", () => {
      $("results-section").classList.add("hidden");
      $("generator").scrollIntoView({ behavior: "smooth" });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initIcons();
    initTheme();
    initNavigation();
    initTiltCards();
    initQuizControls();
    initThreeBackground();
  });
})();
