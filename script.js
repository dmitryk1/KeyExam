charRight = ' ';
rightAns = -1;
trigSt = 0;
wrongAns = 0;
strLeft='';
timeDuration = 0
charKey = 'Press „Space“!'

function go(addr) {
	window.open(addr,"MyWin", "width=2000,height=600,top=100,left=10,menubar=no");
}
function myTime() {
	time2 = new Date().getTime()
	timeDuration = timeDuration + (time2 - time1) / 1000
}
function speedSt() {
	var z = (rightAns * 60 / timeDuration).toFixed(0)
	return z
}
function pauseStm() {
	if ((confirm("Result:\n\nPoked-in: " + rightAns + "\n\nSpeed: " + speedSt() + " cpm\n\nErrors: " + mistakes() + "%\n\nResume?"))) 
	{
		time1 = new Date().getTime()
		charKey = 'Exit pause'
	}
	else
	{
		window.close()
	}
}

function pauseEsc(event) {
    if (event.keyCode == 27) 
	{
        myTime()
        pauseStm()
        return;
    }
}
function getChar(event) {
	if ((event.which == 13) || (event.keyCode == 13)) 
	{
        return '¶';
    }
	if (event.which == null) 
	{ // IE
		if (event.keyCode < 32) 
		{
			return 'Special or function key';
		}
		return String.fromCharCode(event.keyCode)
	}

	if (event.which != 0 && event.charCode != 0) { // все кроме IE
		if (event.which < 32) 
		{
			return 'Special or function key';
		}
		return String.fromCharCode(event.which); // остальные
	}

	return 'Special or function key';
}
function charRightnbsp() { //делает пробелы в тексте неразрывными
	charRight = txtRight.charAt(0);
	if (charRight == ' ') 
	{
		charRight = ' ';   //неразрывный
		txtRight = charRight + txtRight.slice(1);
	};
}
function mistakes() {
	if (rightAns > 0)
	{
		var zz = wrongAns * 100 / rightAns
	}
	else
	{
		zz = wrongAns * 100
	}
	return zz.toFixed(1)
}
function readySt() {  //прогресс бар
	var zz = rightAns * 98 / totalChar
	return zz.toFixed(1)
}
function mark() {
	var zz = Math.floor(6 - mistakes())
	if (zz > 5) zz=5
	if (zz < 0) zz=0
	if ((speedSt() < 100) && (zz > 2)) zz="try faster, until only «3»"
	if (speedSt() < 60) zz="too slow, need to practice"
	return zz
}

function stamina() {   //проверяет введенный символ
	if (charKey == 'Exit pause')
	{	
		return
	}
	if (trigSt == 0) 
	{ //стартуем
		if (charKey == ' ') 
		{
			trigSt = 1
			time1 = new Date().getTime()
			document.getElementById('startS').innerHTML ='Stop';
		}
		else 
		{
			return
		}
	}
	if (charKey == ' ') 
	{
		charKey = ' ';   //неразрывный
	}
	if (charRight == charKey) {
		rightAns++
		strLeft=strLeft+charRight;
		document.getElementById('leftRed').innerHTML = strLeft.substr(-12);
		txtRight=txtRight.slice(1);
		charRightnbsp();
		strRight=txtRight;
		document.getElementById('redRight').innerHTML = strRight.substr(0, 16);
		document.getElementById('barSt').style.width = readySt() + '%';
		if (txtRight == '') {
			myTime()
			if (confirm("Result:\n\nPoked-in: " + rightAns + "\n\nSpeed: " + speedSt() + " cpm\n\nErrors: " + mistakes() + "%\nYour mark: " + mark() + "\n\nRepeat?")) 
			{
				window.location.href=urll
			}
			else
			{
				window.close()
			}
		}
	}
	else 
	{
		wrongAns++;
	}
}

function startStm() { //старт из меню
	if (trigSt == 1) {
		myTime()
		pauseStm()
		}
	else
		charKey = ' '
		stamina()
}
function vd() {
	alert('Network edition «Stamina online» 6+\nFounder and editor-in-chief: Sokolov Vladimir Viktorovich\nЕ-Маil: a@staminaon.com\nPhones: +7(952)7002504\nThe network edition is registered in the Federal Service for Supervision of Communications, Information Technology and Mass Media\nCertificate of registration of the mass media ЭЛ № ФС 77 - 73393 dated 03 August 2018');
}
