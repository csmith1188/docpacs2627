const dotenv=require('dotenv');
dotenv.config();
const PORT=process.env.PORT
const SECRET=process.env.SECRET
const http=require("http");
const express=require("express");
const sessions=require("express-session");
const socket=require("socket.io");
const app=express();
const server=http.createServer(app);
const socketServer=new socket.Server(server);
server.listen(PORT);
app.set('view engine','ejs');
app.use(express.urlencoded({extended:false}));
app.use(sessions({secret:SECRET,resave:false,saveUninitialized:false}));
app.post('/login',(req,res)=>{
    const username=req.body.username
    req.session.username=username
    res.redirect('/chat')
});
app.get('/login',(req,res)=>{
    res.render('login')
});
app.get('/chat',(req,res)=>{
    if(!req.session.username){res.redirect('/login')
    }else{res.render('chat',req.session.username)}
});