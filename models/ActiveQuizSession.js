import mongoose from 'mongoose';

const activeQuizSessionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    sessionId: {
        type: String,
        required: true
    },
    moduleId: {
        type: String,
        default: 'inQuizzo'
    },
    // Human-readable title for the dashboard (e.g. video title)
    title: {
        type: String,
        default: ''
    },
    gameType: {
        type: String,
        enum: ['quiz', 'mcq', 'voice'],
        required: true
    },
    // Store the configuration (topic, domain, etc.)
    config: {
        domain: String,
        category: String,
        subCategory: String,
        topic: String,
        difficulty: String,
        level: Number
    },
    // Progress tracking
    questionsAnswered: {
        type: Number,
        default: 0
    },
    correctCount: {
        type: Number,
        default: 0
    },
    totalScore: {
        type: Number,
        default: 0
    },
    // Store the current set of questions fetched
    questions: [{
        question: String,
        correctAnswer: String,
        options: [String], // for MCQ
        id: String
    }],
    // Recent answered questions, so a resumed quiz can still show them
    chatHistory: [mongoose.Schema.Types.Mixed],
    // Flexible state map for frontend needs (e.g. selected answers, currentIndex)
    quizState: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    lastUpdated: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true,
    // The old collection, "activequizsessions", allows only one session per user in total.
    // Its rows delete themselves after 24 hours, so nothing has to be moved.
    collection: 'activesessions'
});

// One session per user in each module, so a quiz and a video lesson don't replace each other
activeQuizSessionSchema.index({ userId: 1, moduleId: 1 }, { unique: true });

// Auto-delete sessions older than 24 hours
activeQuizSessionSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 86400 });

const ActiveQuizSession = mongoose.models.ActiveQuizSession || mongoose.model('ActiveQuizSession', activeQuizSessionSchema);
export default ActiveQuizSession;
