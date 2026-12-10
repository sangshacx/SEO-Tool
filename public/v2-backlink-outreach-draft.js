const clean=(v,n)=>typeof v==="string"?v.trim().replace(/[\r\n]+/g," ").slice(0,n):"";
export function buildOutreachDraft({own,source,channel,company,resourceUrl,value,recipientNote}){
 const brand=clean(company,120),benefit=clean(value,800),note=clean(recipientNote,300);
 if(!brand||!benefit||!note)throw Error("Fill company, specific relevance evidence and useful resource description.");
 let u;try{u=new URL(resourceUrl);}catch{throw Error("Enter an actual own-site resource URL.");}
 if(!["https:","http:"].includes(u.protocol)||u.username||u.password||u.port||!(u.hostname===own||u.hostname.endsWith("."+own)))throw Error("Resource must be on your selected site.");
 const templates={
 directory:["Supplier listing inquiry","Could you let me know whether our company qualifies for your supplier directory, what information you require, and whether a website link is included in the free or paid listing options?"],
 guest_article:["Technical article contribution inquiry","Would your editorial team consider an original technical contribution on this subject? I would be happy to discuss your editorial requirements, and whether a relevant resource citation is appropriate."],
 editorial:["Relevant technical resource for your readers","If the resource would be useful for your readers, would your editorial team consider it for a future update? Please use your own editorial judgment."],
 association:["Membership and supplier resource inquiry","Could you share your membership eligibility and whether qualified suppliers may be included in your resource directory? Please let me know any applicable fees."],
 partner:["Supplier resource inquiry","Would this resource be relevant to your supplier or partner information? Could you share your qualification criteria and any applicable fees?"],
 resource:["Resource inclusion inquiry","Would you consider this resource for your relevant resource page if it meets your editorial requirements?"],
 other:["Website resource inquiry","Could you point me to the appropriate editorial or supplier-directory contact and explain your inclusion requirements?"]
 };
 const [subject,ask]=templates[channel]??templates.other;
 return {subject,body:["Hello "+source+" team,","I am writing on behalf of "+brand+".","I am contacting you because "+note+".","Our resource: "+u.href,benefit,ask,"Thank you for your time.","Best regards,","[Your name]",""+brand].join("\n\n"),note:"Draft only; user-supplied company, relevance and resource facts require review. No claimed relationship or guarantee; no request for paid followed links."};
}
