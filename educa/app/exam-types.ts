export type ExamQuestion={id:string;text:string;options:string[];correct?:number};
export type Exam={id:string;owner:string;teacher_name:string;title:string;description:string;passing_score:number|null;published:boolean;questions:ExamQuestion[];question_count:number};
export type Attempt={id:string;exam_id:string;answers:Record<string,number>;score:number|null;eligible:boolean;submitted_at:string|null;updated_at:string;snapshot:{title:string;passing_score:number|null;questions:ExamQuestion[]}};
export type CertificateRequest={id:string;exam_id:string;user_id:string;student_name:string;student_email:string;exam_title:string;teacher_name:string;requested_at:string;issued_at:string|null;participant_name:string|null;issue_date:string|null;score:number;passing_score:number|null};
export type ExamData={exams:Exam[];attempts:Attempt[];requests:CertificateRequest[]};
