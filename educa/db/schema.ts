import { pgTable, text, integer, primaryKey, timestamp, boolean, customType, jsonb, date, uniqueIndex } from "drizzle-orm/pg-core";
const bytea=customType<{data:Buffer}>({dataType:()=>"bytea"});
export const members = pgTable("members", { email: text("email").primaryKey(), userId: text("user_id").notNull().unique(), name: text("name").notNull(), role: text("role").notNull(), active: integer("active").notNull().default(1),passwordHash:text("password_hash"),phone:text("phone").notNull().default(""),bio:text("bio").notNull().default(""),createdBy:text("created_by"),createdAt:text("created_at").notNull(),lastLogin:text("last_login"),mustChangePassword:integer("must_change_password").notNull().default(0) });
export const courses = pgTable("courses", { id: text("id").primaryKey(), owner: text("owner").notNull(), data: text("data").notNull() });
export const progress = pgTable("progress", { userId: text("user_id").notNull(), courseId: text("course_id").notNull(), lessonId: text("lesson_id").notNull(), completedAt: text("completed_at").notNull() }, (t) => [primaryKey({ columns: [t.userId, t.courseId, t.lessonId] })]);
export const notes = pgTable("notes", { userId: text("user_id").notNull(), lessonId: text("lesson_id").notNull(), content: text("content").notNull() }, (t) => [primaryKey({ columns: [t.userId, t.lessonId] })]);
export const submissions = pgTable("submissions", { id: text("id").primaryKey(), userId: text("user_id").notNull(), courseId: text("course_id").notNull(), assessmentId: text("assessment_id").notNull(), score: integer("score").notNull(), answers: text("answers").notNull(), createdAt: text("created_at").notNull() });
export const lives = pgTable("lives", { id: text("id").primaryKey(), courseId: text("course_id").notNull(), title: text("title").notNull(), startsAt: text("starts_at").notNull(), duration: integer("duration").notNull(), url: text("url").notNull(), owner: text("owner").notNull() });
export const assets = pgTable("assets", { id: text("id").primaryKey(), courseId: text("course_id").notNull(), name: text("name").notNull(), mime: text("mime").notNull(), size: integer("size").notNull(),content:bytea("content") });
export const enrollments = pgTable("enrollments", { userId:text("user_id").notNull(), courseId:text("course_id").notNull(), createdAt:text("created_at").notNull() },t=>[primaryKey({columns:[t.userId,t.courseId]})]);
export const favorites = pgTable("favorites", { userId:text("user_id").notNull(), courseId:text("course_id").notNull() },t=>[primaryKey({columns:[t.userId,t.courseId]})]);
export const studyTasks = pgTable("study_tasks", { id:text("id").primaryKey(), userId:text("user_id").notNull(), courseId:text("course_id"), title:text("title").notNull(), dueDate:text("due_date").notNull(), minutes:integer("minutes").notNull(), done:integer("done").notNull().default(0) });
export const discussions = pgTable("discussions", { id:text("id").primaryKey(), courseId:text("course_id").notNull(), userId:text("user_id").notNull(), name:text("name").notNull(), role:text("role").notNull(), content:text("content").notNull(), parentId:text("parent_id"), resolved:integer("resolved").notNull().default(0), createdAt:text("created_at").notNull() });
export const examAttempts = pgTable("exam_attempts", { id:text("id").primaryKey(), userId:text("user_id").notNull(), courseId:text("course_id").notNull(), assessmentId:text("assessment_id").notNull(), snapshot:text("snapshot").notNull(), startedAt:text("started_at").notNull(), deadline:text("deadline"), submitted:integer("submitted").notNull().default(0) });
export const sessions=pgTable("sessions",{tokenHash:text("token_hash").primaryKey(),userId:text("user_id").notNull().references(()=>members.userId,{onDelete:"cascade"}),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow()});
export const invitations=pgTable("invitations",{id:text("id").primaryKey(),codeHash:text("code_hash").notNull().unique(),codeHint:text("code_hint").notNull(),label:text("label").notNull(),role:text("role").notNull(),email:text("email"),createdBy:text("created_by").references(()=>members.userId),courseId:text("course_id").references(()=>courses.id),maxUses:integer("max_uses").notNull(),uses:integer("uses").notNull().default(0),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),revoked:boolean("revoked").notNull().default(false),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow()});
export const invitationUses=pgTable("invitation_uses",{id:text("id").primaryKey(),invitationId:text("invitation_id").notNull().references(()=>invitations.id),userId:text("user_id").notNull().references(()=>members.userId),usedAt:timestamp("used_at",{withTimezone:true}).notNull().defaultNow()});
export const teacherStudents=pgTable("teacher_students",{teacherId:text("teacher_id").notNull().references(()=>members.userId),studentId:text("student_id").notNull().references(()=>members.userId)},t=>[primaryKey({columns:[t.teacherId,t.studentId]})]);
export const auditLog=pgTable("audit_log",{id:text("id").primaryKey(),actorId:text("actor_id"),actorName:text("actor_name").notNull(),action:text("action").notNull(),target:text("target").notNull(),detail:text("detail").notNull().default(""),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow()});
export const authLimits=pgTable("auth_limits",{key:text("key").primaryKey(),attempts:integer("attempts").notNull(),windowStart:timestamp("window_start",{withTimezone:true}).notNull()});
export const passwordResets=pgTable("password_resets",{id:text("id").primaryKey(),tokenHash:text("token_hash").notNull().unique(),userId:text("user_id").notNull().references(()=>members.userId),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),used:boolean("used").notNull().default(false)});
export const schemaMigrations=pgTable("schema_migrations",{name:text("name").primaryKey(),appliedAt:timestamp("applied_at",{withTimezone:true}).notNull().defaultNow()});
// Current portal. Earlier tables above preserve historical records only.
export const portalMaterials=pgTable('portal_materials',{
 id:text('id').primaryKey(),title:text('title').notNull(),description:text('description').notNull().default(''),
 category:text('category').notNull(),resource:text('resource').notNull().default(''),name:text('name').notNull(),size:integer('size').notNull(),
 content:bytea('content').notNull(),owner:text('owner').notNull().references(()=>members.userId),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
});
export const portalReading=pgTable('portal_reading',{
 userId:text('user_id').notNull().references(()=>members.userId,{onDelete:'cascade'}),materialId:text('material_id').notNull().references(()=>portalMaterials.id,{onDelete:'cascade'}),
 page:integer('page').notNull().default(1),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.userId,t.materialId]})]);
export const portalPositions=pgTable('portal_positions',{
 userId:text('user_id').primaryKey().references(()=>members.userId,{onDelete:'cascade'}),section:text('section').notNull(),materialId:text('material_id').references(()=>portalMaterials.id,{onDelete:'set null'}),
 page:integer('page').notNull().default(1),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
});
export const portalPosts=pgTable('portal_posts',{
 id:text('id').primaryKey(),channel:text('channel').notNull(),userId:text('user_id').notNull().references(()=>members.userId),content:text('content').notNull(),
 parentId:text('parent_id'),materialId:text('material_id').references(()=>portalMaterials.id,{onDelete:'set null'}),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
});
export const portalExams=pgTable('portal_exams',{
 id:text('id').primaryKey(),owner:text('owner').notNull().references(()=>members.userId),title:text('title').notNull(),description:text('description').notNull().default(''),
 questions:jsonb('questions').notNull(),passingScore:integer('passing_score'),published:boolean('published').notNull().default(true),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
});
export const portalExamAttempts=pgTable('portal_exam_attempts',{
 id:text('id').primaryKey(),examId:text('exam_id').notNull().references(()=>portalExams.id),userId:text('user_id').notNull().references(()=>members.userId),snapshot:jsonb('snapshot').notNull(),answers:jsonb('answers').notNull().default({}),
 score:integer('score'),eligible:boolean('eligible').notNull().default(false),startedAt:timestamp('started_at',{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),submittedAt:timestamp('submitted_at',{withTimezone:true}),
});
export const portalCertificateRequests=pgTable('portal_certificate_requests',{
 id:text('id').primaryKey(),examId:text('exam_id').notNull().references(()=>portalExams.id),userId:text('user_id').notNull().references(()=>members.userId),attemptId:text('attempt_id').notNull().references(()=>portalExamAttempts.id),
 requestedAt:timestamp('requested_at',{withTimezone:true}).notNull().defaultNow(),issuedAt:timestamp('issued_at',{withTimezone:true}),issuedBy:text('issued_by').references(()=>members.userId),participantName:text('participant_name'),issueDate:date('issue_date'),pdf:bytea('pdf'),
},t=>[uniqueIndex('portal_certificate_user_exam').on(t.examId,t.userId)]);
